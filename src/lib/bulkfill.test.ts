import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  autoMap,
  outputName,
  parseDelimited,
  rowValues,
  uniqueNames,
  type BulkField,
} from "./bulkfill";
import { fillForm, mergePdfs, readFormFields } from "./pdftools";
import { TEMPLATES } from "./templates";

beforeAll(() => {
  // pdfium.ts loads its wasm with fetch(assetUrl); serve it from node_modules.
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    if (typeof input === "string" && input.endsWith(".wasm")) {
      const wasm = await readFile(
        new URL("../../node_modules/@embedpdf/pdfium/dist/pdfium.wasm", import.meta.url),
      );
      return new Response(wasm, { headers: { "Content-Type": "application/wasm" } });
    }
    return realFetch(input as RequestInfo, init);
  });
});

/** Every character PDFium can extract from the first page, form XObjects included. */
async function pageText(bytes: Uint8Array): Promise<string> {
  const { getPdfium } = await import("./pdfium");
  const mod = await getPdfium();
  const rt = mod.pdfium as unknown as {
    HEAPU8: Uint8Array;
    wasmExports: { malloc: (n: number) => number; free: (p: number) => void };
  };
  const ptr = rt.wasmExports.malloc(bytes.length);
  rt.HEAPU8.set(bytes, ptr);
  const doc = mod.FPDF_LoadMemDocument(ptr, bytes.length, "");
  const page = mod.FPDF_LoadPage(doc, 0);
  const textPage = mod.FPDFText_LoadPage(page);
  let text = "";
  for (let i = 0, n = mod.FPDFText_CountChars(textPage); i < n; i++) {
    text += String.fromCodePoint(mod.FPDFText_GetUnicode(textPage, i));
  }
  mod.FPDFText_ClosePage(textPage);
  mod.FPDF_ClosePage(page);
  mod.FPDF_CloseDocument(doc);
  rt.wasmExports.free(ptr);
  return text;
}

describe("parseDelimited", () => {
  it("reads a simple CSV with a header row", () => {
    expect(parseDelimited("name,email\nAda,ada@x.io\nAlan,alan@x.io\n")).toEqual({
      columns: ["name", "email"],
      rows: [
        ["Ada", "ada@x.io"],
        ["Alan", "alan@x.io"],
      ],
    });
  });

  it("handles quotes, doubled quotes, commas and line breaks inside cells", () => {
    const table = parseDelimited('name,note\r\n"Lovelace, Ada","said ""hi""\nthen left"\r\n');
    expect(table.rows).toEqual([["Lovelace, Ada", 'said "hi"\nthen left']]);
  });

  it("strips the byte-order mark Excel writes", () => {
    expect(parseDelimited("﻿name\nAda").columns).toEqual(["name"]);
  });

  it("detects tabs (pasted from a spreadsheet) and semicolons", () => {
    expect(parseDelimited("a\tb\n1, 2\t3").rows).toEqual([["1, 2", "3"]]);
    expect(parseDelimited("a;b\n1,5;2").rows).toEqual([["1,5", "2"]]);
  });

  it("drops empty rows, pads short rows and names blank or repeated headers", () => {
    const table = parseDelimited("name,,name\nAda\n\n,,\nAlan,x,y");
    expect(table.columns).toEqual(["name", "Column 2", "name (2)"]);
    expect(table.rows).toEqual([
      ["Ada", "", ""],
      ["Alan", "x", "y"],
    ]);
  });

  it("returns an empty table for empty input", () => {
    expect(parseDelimited("  \n")).toEqual({ columns: [], rows: [] });
  });
});

const FIELDS: BulkField[] = [
  { name: "full_name", type: "text" },
  { name: "avail_full", type: "checkbox" },
  { name: "plan", type: "dropdown", options: ["Basic", "Premium"] },
  { name: "unmatched", type: "text" },
];

describe("autoMap", () => {
  it("matches names ignoring case, spaces and punctuation", () => {
    expect(autoMap(["Plan", "Full Name", "AVAIL-FULL"], FIELDS)).toEqual({
      full_name: 1,
      avail_full: 2,
      plan: 0,
      unmatched: -1,
    });
  });
});

describe("rowValues", () => {
  const mapping = { full_name: 0, avail_full: 1, plan: 2, unmatched: -1 };

  it("converts cells to field values and skips unmapped fields", () => {
    expect(rowValues(FIELDS, mapping, ["Ada", "Yes", "premium"])).toEqual({
      values: { full_name: "Ada", avail_full: true, plan: "Premium" },
      issues: [],
    });
  });

  it("treats empty and negative words as unticked, and leaves empty choices alone", () => {
    expect(rowValues(FIELDS, mapping, ["", "no", ""]).values).toEqual({
      full_name: "",
      avail_full: false,
    });
  });

  it("reports cells that do not fit instead of dropping them silently", () => {
    const { values, issues } = rowValues(FIELDS, mapping, ["Ada", "maybe", "Gold"]);
    expect(values).toEqual({ full_name: "Ada", avail_full: false });
    expect(issues).toHaveLength(2);
    expect(issues[0]).toContain("avail_full");
    expect(issues[1]).toContain("Gold");
  });
});

describe("outputName and uniqueNames", () => {
  const columns = ["Client", "Invoice No"];

  it("fills column tokens and the row number", () => {
    expect(outputName("{client}-{invoice_no}-{row}", columns, ["Acme", "42"], 0)).toBe(
      "Acme-42-1.pdf",
    );
  });

  it("removes characters that are not allowed in file names", () => {
    expect(outputName("{Client}.pdf", columns, ['A/B: "C"?', ""], 3)).toBe("A B C.pdf");
  });

  it("falls back to the row number when the pattern comes out empty", () => {
    expect(outputName("{nope}", columns, ["Acme", "42"], 4)).toBe("row-5.pdf");
  });

  it("numbers repeated names", () => {
    expect(uniqueNames(["a.pdf", "A.pdf", "b.pdf", "a.pdf"])).toEqual([
      "a.pdf",
      "A (2).pdf",
      "b.pdf",
      "a (3).pdf",
    ]);
  });
});

describe("readFormFields and fillForm", () => {
  const template = (id: string) => TEMPLATES.find((t) => t.id === id)!.build();

  it("lists the fields of a form with their types and choices", async () => {
    const { fields, signed } = await readFormFields(await template("job-application"));
    expect(signed).toBe(false);
    expect(fields.find((f) => f.name === "full_name")?.type).toBe("text");
    expect(fields.find((f) => f.name === "avail_remote")?.type).toBe("checkbox");

    const survey = await readFormFields(await template("feedback"));
    const rating = survey.fields.find((f) => f.type === "radio");
    expect(rating?.options).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("reports no fields for a document without a form", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    expect(await readFormFields(await doc.save())).toEqual({ fields: [], signed: false });
  });

  it("fills a row end to end and keeps the form fillable", async () => {
    const bytes = await template("job-application");
    const { fields } = await readFormFields(bytes);
    const table = parseDelimited("Full Name,Email,Avail Remote\nAda Lovelace,ada@x.io,yes\n");
    const { values, issues } = rowValues(fields, autoMap(table.columns, fields), table.rows[0]);
    expect(issues).toEqual([]);

    const out = await PDFDocument.load(await fillForm(bytes, values));
    const form = out.getForm();
    expect(form.getTextField("full_name").getText()).toBe("Ada Lovelace");
    expect(form.getTextField("email").getText()).toBe("ada@x.io");
    expect(form.getCheckBox("avail_remote").isChecked()).toBe(true);
    expect(form.getCheckBox("avail_full").isChecked()).toBe(false);
  });

  it("flattens when asked, leaving no fields behind", async () => {
    const bytes = await template("job-application");
    const flat = await fillForm(bytes, { full_name: "Ada Lovelace" }, { flatten: true });
    const { fields } = await readFormFields(flat);
    expect(fields).toEqual([]);
    const page = (await PDFDocument.load(flat)).getPage(0);
    expect(page.node.Annots()?.size() ?? 0).toBe(0);
    // The value is now page content, so the text layer contains it.
    expect(await pageText(flat)).toContain("Ada Lovelace");
  });

  it("merges flattened copies into one PDF, one page per row", async () => {
    const bytes = await template("job-application");
    const copies = await Promise.all(
      ["Ada Lovelace", "Alan Turing"].map((full_name) =>
        fillForm(bytes, { full_name }, { flatten: true }),
      ),
    );
    const merged = await mergePdfs(copies);
    expect((await PDFDocument.load(merged)).getPageCount()).toBe(2);
    expect((await readFormFields(merged)).fields).toEqual([]);
  });
});
