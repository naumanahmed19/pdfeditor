import {
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
} from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  BRAND_KIT_STORAGE_KEY,
  EMPTY_BRAND_KIT,
  loadBrandKit,
  parseBrandKitFile,
  sanitizeBrandKit,
  saveBrandKit,
  serializeBrandKit,
  type BrandKit,
} from "../brandKit";
import { applyCoverPage, COVER_LAYOUTS } from "./cover";
import { BrandingError, INK, WHITE, readableOn, wrapText } from "./draw";
import { detailsLine } from "../brandKit";
import { applyLetterhead, LETTERHEAD_LAYOUTS } from "./letterhead";
import { applyDocumentProperties, extractSinglePage } from "./properties";
import { applySignatureBlock } from "./signature";
import { applyBrandStamp, applyBrandWatermark } from "./stamp";
import {
  buildForm,
  buildInvoice,
  buildLetter,
  formatMoney,
  invoiceTotals,
  parseFormFields,
} from "./templates";

// 1x1 transparent PNG.
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const kit: BrandKit = {
  ...EMPTY_BRAND_KIT,
  firmName: "Hartley & Rowe LLP",
  tagline: "Solicitors",
  contactLine: "12 King Street, Leeds",
  logoDataUrl: PNG,
  signerName: "Jordan Avery",
  signerTitle: "Partner",
};

async function blankPdf(pages: number, size: [number, number] = [400, 600]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage(size);
  return doc.save();
}

/** Decoded content of each page, so tests can look for drawn text. */
async function pageContents(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const contents = page.node.Contents();
    if (!contents) return "";
    const streams =
      contents instanceof PDFRawStream
        ? [contents]
        : "asArray" in contents
          ? contents.asArray().map((ref) => doc.context.lookup(ref))
          : [];
    return streams
      .filter((stream): stream is PDFRawStream => stream instanceof PDFRawStream)
      .map((stream) => new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode()))
      .join("\n");
  });
}

/** pdf-lib writes drawn text as an uppercase hex string. */
const drawn = (text: string) =>
  Array.from(text, (char) => char.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase()).join("");

describe("letterhead", () => {
  const drawnLayouts = LETTERHEAD_LAYOUTS.map((l) => l.id).filter((id) => id !== "own");
  it.each(drawnLayouts)("draws the %s layout on every page", async (layout) => {
    const pages = await pageContents(await applyLetterhead(await blankPdf(3), { kit, layout }));
    expect(pages).toHaveLength(3);
    for (const content of pages) {
      expect(content).toContain(drawn("Hartley & Rowe LLP"));
      expect(content).toContain(drawn("12 King Street, Leeds"));
    }
  });

  it("stamps only the pages it is given", async () => {
    const pages = await pageContents(
      await applyLetterhead(await blankPdf(3), { kit, layout: "classic", pages: [0] }),
    );
    expect(pages.map((content) => content.includes(drawn("Hartley & Rowe LLP")))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("refuses an empty brand kit", async () => {
    await expect(
      applyLetterhead(await blankPdf(1), { kit: EMPTY_BRAND_KIT, layout: "classic" }),
    ).rejects.toBeInstanceOf(BrandingError);
  });

  it("explains text the built-in fonts cannot draw instead of writing junk", async () => {
    await expect(
      applyLetterhead(await blankPdf(1), {
        kit: { ...EMPTY_BRAND_KIT, firmName: "شركة" },
        layout: "classic",
      }),
    ).rejects.toThrow(/can't draw/);
  });

  it("records the firm as author and company, unless the kit opts out", async () => {
    const stamped = await PDFDocument.load(
      await applyLetterhead(await blankPdf(1), { kit, layout: "classic" }),
    );
    expect(stamped.getAuthor()).toBe("Jordan Avery");
    const info = stamped.context.lookup(stamped.context.trailerInfo.Info) as unknown as {
      get: (key: PDFName) => { decodeText: () => string } | undefined;
    };
    expect(info.get(PDFName.of("Company"))?.decodeText()).toBe("Hartley & Rowe LLP");

    const untouched = await PDFDocument.load(
      await applyLetterhead(await blankPdf(1), {
        kit: { ...kit, stampProperties: false },
        layout: "classic",
      }),
    );
    expect(untouched.getAuthor()).toBeUndefined();
  });
});

describe("cover page", () => {
  const content = {
    kit,
    title: "Annual Review",
    subtitle: "Findings",
    preparedFor: "Northwind Ltd",
    reference: "HR-2291",
    date: "5 December 2026",
  };

  it.each(COVER_LAYOUTS.map((l) => l.id))("inserts a %s cover before page 1", async (layout) => {
    const out = await applyCoverPage(await blankPdf(2, [500, 700]), { ...content, layout });
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getPage(0).getSize()).toEqual({ width: 500, height: 700 });
    const [cover, second] = await pageContents(out);
    expect(cover).toContain(drawn("Annual Review"));
    expect(cover).toContain(drawn("Northwind Ltd"));
    expect(second).not.toContain(drawn("Annual Review"));
  });

  it("wraps a long title instead of running off the page", async () => {
    const title = "A Very Long Report Title That Cannot Possibly Fit On One Line Of The Cover";
    const [cover] = await pageContents(
      await applyCoverPage(await blankPdf(1), { ...content, layout: "classic", title }),
    );
    expect(cover).not.toContain(drawn(title));
    expect(cover).toContain(drawn("A Very Long"));
  });

  it("needs a title", async () => {
    await expect(
      applyCoverPage(await blankPdf(1), { ...content, layout: "classic", title: " " }),
    ).rejects.toThrow(/title/);
  });
});

describe("stamps and watermarks", () => {
  it("draws the wording in capitals with the firm and date", async () => {
    const [page] = await pageContents(
      await applyBrandStamp(await blankPdf(1), {
        kit,
        label: "Approved",
        showFirm: true,
        date: "5 December 2026",
        corner: "top-right",
      }),
    );
    expect(page).toContain(drawn("APPROVED"));
    expect(page).toContain(drawn("Hartley & Rowe LLP"));
    expect(page).toContain(drawn("5 December 2026"));
  });

  it("needs stamp wording", async () => {
    await expect(
      applyBrandStamp(await blankPdf(1), { kit, label: "", showFirm: true, date: "", corner: "top-left" }),
    ).rejects.toBeInstanceOf(BrandingError);
  });

  it("draws a text watermark on the chosen pages", async () => {
    const pages = await pageContents(
      await applyBrandWatermark(await blankPdf(2), {
        kit,
        kind: "text",
        text: "CONFIDENTIAL",
        opacity: 0.15,
        pages: [1],
      }),
    );
    expect(pages.map((content) => content.includes(drawn("CONFIDENTIAL")))).toEqual([false, true]);
  });

  it("asks for a logo before a logo watermark", async () => {
    await expect(
      applyBrandWatermark(await blankPdf(1), {
        kit: { ...kit, logoDataUrl: null },
        kind: "logo",
        text: "",
        opacity: 0.1,
      }),
    ).rejects.toThrow(/logo/);
  });
});

describe("signature block", () => {
  const block = {
    kit,
    closing: "Yours sincerely,",
    signerName: "Jordan Avery",
    signerTitle: "Partner",
    showFirm: true,
    showLogo: true,
    date: "5 December 2026",
    side: "left" as const,
    fromBottom: 72,
  };

  it("goes on the requested page only", async () => {
    const pages = await pageContents(
      await applySignatureBlock(await blankPdf(3), { ...block, pageIndex: 2 }),
    );
    expect(pages.map((content) => content.includes(drawn("Jordan Avery")))).toEqual([
      false,
      false,
      true,
    ]);
    expect(pages[2]).toContain(drawn("Yours sincerely,"));
    expect(pages[2]).toContain(drawn("Partner"));
  });

  it("needs a signer", async () => {
    await expect(
      applySignatureBlock(await blankPdf(1), { ...block, signerName: "", pageIndex: 0 }),
    ).rejects.toThrow(/person signing/);
  });
});

describe("templates", () => {
  const base = { kit, layout: "classic" as const, paper: "a4" as const };

  it("builds a letter that flows onto more pages, each with the letterhead", async () => {
    const body = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} of the letter.\n`).join("\n");
    const out = await buildLetter({
      ...base,
      date: "5 December 2026",
      recipient: "Ms A. Client\n1 High Street",
      subject: "Your matter",
      body,
      closing: "Yours sincerely,",
    });
    const pages = await pageContents(out);
    expect(pages.length).toBeGreaterThan(1);
    for (const content of pages) expect(content).toContain(drawn("Hartley & Rowe LLP"));
    expect(pages[0]).toContain(drawn("Ms A. Client"));
    expect(pages[pages.length - 1]).toContain(drawn("Jordan Avery"));
    expect((await PDFDocument.load(out)).getTitle()).toBe("Your matter");
  });

  it("needs a letter body", async () => {
    await expect(
      buildLetter({ ...base, date: "", recipient: "", subject: "", body: " ", closing: "" }),
    ).rejects.toThrow(/body/);
  });

  it("totals an invoice to the cent", () => {
    const items = [
      { description: "Advice", quantity: 1.5, rate: 199.99 },
      { description: "Filing fee", quantity: 3, rate: 0.1 },
    ];
    expect(invoiceTotals(items, 20)).toEqual({ subtotal: 300.29, tax: 60.06, total: 360.35 });
    expect(invoiceTotals(items, 0)).toEqual({ subtotal: 300.29, tax: 0, total: 300.29 });
  });

  it("formats money with separators", () => {
    expect(formatMoney(1234567.5, "$")).toBe("$1,234,567.50");
    expect(formatMoney(0, "EUR ")).toBe("EUR 0.00");
    expect(formatMoney(-12.3, "£")).toBe("-£12.30");
  });

  it("builds an invoice with its lines and totals", async () => {
    const out = await buildInvoice({
      ...base,
      number: "INV-0042",
      date: "5 December 2026",
      dueDate: "4 January 2027",
      client: "Northwind Ltd\n1 High Street",
      currency: "$",
      items: [
        { description: "Advice", quantity: 2, rate: 150 },
        { description: "", quantity: 9, rate: 9 },
      ],
      taxLabel: "VAT",
      taxRate: 20,
      notes: "Payment within 30 days.",
    });
    const [page] = await pageContents(out);
    expect(page).toContain(drawn("INV-0042"));
    expect(page).toContain(drawn("$300.00"));
    expect(page).toContain(drawn("VAT (20%)"));
    expect(page).toContain(drawn("$360.00"));
  });

  it("repeats the table header when an invoice runs onto another page", async () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      description: `Line ${i + 1}`,
      quantity: 1,
      rate: 10,
    }));
    const pages = await pageContents(
      await buildInvoice({
        ...base,
        number: "1",
        date: "",
        dueDate: "",
        client: "",
        currency: "$",
        items,
        taxLabel: "",
        taxRate: 0,
        notes: "",
      }),
    );
    expect(pages.length).toBeGreaterThan(1);
    for (const content of pages) expect(content).toContain(drawn("DESCRIPTION"));
  });

  it("needs at least one described invoice line", async () => {
    await expect(
      buildInvoice({
        ...base,
        number: "1",
        date: "",
        dueDate: "",
        client: "",
        currency: "$",
        items: [{ description: " ", quantity: 1, rate: 1 }],
        taxLabel: "",
        taxRate: 0,
        notes: "",
      }),
    ).rejects.toThrow(/at least one/);
  });

  it("reads the form field list", () => {
    expect(parseFormFields("# Details\nFull name\nAddress+\n\n[ ] I agree\n[] Also")).toEqual([
      { kind: "heading", label: "Details" },
      { kind: "text", label: "Full name", multiline: false },
      { kind: "text", label: "Address", multiline: true },
      { kind: "checkbox", label: "I agree" },
      { kind: "checkbox", label: "Also" },
    ]);
  });

  it("builds a form with real, uniquely named fields", async () => {
    const out = await buildForm({
      ...base,
      title: "Client intake",
      intro: "Please complete.",
      fields: "# Details\nFull name\nFull name\nAddress+\n[ ] I agree",
    });
    const fields = (await PDFDocument.load(out)).getForm().getFields();
    expect(fields.map((field) => field.getName())).toEqual([
      "Full_name",
      "Full_name_2",
      "Address",
      "I_agree",
    ]);
    expect(fields.map((field) => field.constructor.name)).toEqual([
      "PDFTextField",
      "PDFTextField",
      "PDFTextField",
      "PDFCheckBox",
    ]);
  });
});

describe("document properties", () => {
  it("writes the properties", async () => {
    const doc = await PDFDocument.load(
      await applyDocumentProperties(await blankPdf(1), {
        author: "Jordan Avery",
        company: "Hartley & Rowe LLP",
        title: "Engagement letter",
        keywords: "engagement, client",
      }),
    );
    expect(doc.getAuthor()).toBe("Jordan Avery");
    expect(doc.getTitle()).toBe("Engagement letter");
    expect(doc.getKeywords()).toBe("engagement client");
  });

  it("needs something to write", async () => {
    await expect(applyDocumentProperties(await blankPdf(1), { author: " " })).rejects.toBeInstanceOf(
      BrandingError,
    );
  });

  it("extracts one page for previews", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([100, 100]);
    doc.addPage([200, 300]);
    const single = await PDFDocument.load(await extractSinglePage(await doc.save(), 1));
    expect(single.getPageCount()).toBe(1);
    expect(single.getPage(0).getSize()).toEqual({ width: 200, height: 300 });
  });
});

describe("drawing helpers", () => {
  it("wraps words and breaks one that is wider than the line", async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    expect(wrapText(font, "one two\n\nthree", 10, 500)).toEqual(["one two", "", "three"]);
    const lines = wrapText(font, "a Supercalifragilisticexpialidocious b", 10, 60);
    expect(lines.length).toBeGreaterThan(3);
    expect(lines.join("").replace(/ /g, "")).toBe("aSupercalifragilisticexpialidociousb");
    for (const line of lines) expect(font.widthOfTextAtSize(line, 10)).toBeLessThanOrEqual(60);
  });

  it("picks legible text for the accent colour", () => {
    expect(readableOn("#1d4ed8")).toEqual(WHITE);
    expect(readableOn("#fde047")).toEqual(INK);
  });
});

describe("brand kit", () => {
  function memoryStorage() {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
  }

  it("round-trips through storage", () => {
    const storage = memoryStorage();
    expect(saveBrandKit(kit, storage)).toBe(true);
    expect(loadBrandKit(storage)).toEqual(kit);
  });

  it("returns an empty kit when nothing or garbage is stored", () => {
    const storage = memoryStorage();
    expect(loadBrandKit(storage)).toEqual(EMPTY_BRAND_KIT);
    storage.setItem(BRAND_KIT_STORAGE_KEY, "{not json");
    expect(loadBrandKit(storage)).toEqual(EMPTY_BRAND_KIT);
  });

  it("upgrades a kit saved before newer fields existed", () => {
    expect(sanitizeBrandKit({ firmName: "Acme", accentColor: "#112233" })).toEqual({
      ...EMPTY_BRAND_KIT,
      firmName: "Acme",
      accentColor: "#112233",
    });
  });

  it("drops unsupported logos and invalid colours", () => {
    expect(
      sanitizeBrandKit({
        firmName: 7,
        accentColor: "red",
        logoDataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      }),
    ).toEqual(EMPTY_BRAND_KIT);
  });

  it("exports to a file a colleague can import", () => {
    expect(parseBrandKitFile(serializeBrandKit(kit))).toEqual(kit);
  });

  it("rejects files that are not a brand kit", () => {
    expect(() => parseBrandKitFile("not json")).toThrow(/not a PickPDF brand kit/);
    expect(() => parseBrandKitFile(JSON.stringify({ firmName: "Acme" }))).toThrow(
      /not a PickPDF brand kit/,
    );
  });
});

describe("pages that are rotated or cropped", () => {
  async function tweaked(tweak: (doc: PDFDocument) => void): Promise<Uint8Array> {
    const doc = await PDFDocument.load(await blankPdf(1, [800, 600]));
    tweak(doc);
    return doc.save();
  }
  const sideways = (angle: number) =>
    tweaked((doc) => doc.getPage(0).setRotation({ type: "degrees" as never, angle }));

  it("draws upright on a scan stored sideways", async () => {
    const [quarter] = await pageContents(
      await applyLetterhead(await sideways(90), { kit, layout: "classic" }),
    );
    expect(quarter).toContain("0 1 -1 0 800 0 cm");
    const [threeQuarter] = await pageContents(
      await applyBrandStamp(await sideways(270), {
        kit,
        label: "Paid",
        showFirm: true,
        date: "",
        corner: "top-right",
      }),
    );
    expect(threeQuarter).toContain("0 -1 1 0 0 600 cm");
    const [upsideDown] = await pageContents(
      await applyBrandWatermark(await sideways(180), { kit, kind: "text", text: "Draft", opacity: 0.2 }),
    );
    expect(upsideDown).toContain("-1 0 0 -1 800 600 cm");
  });

  it("draws inside the visible area of a cropped page", async () => {
    const cropped = await tweaked((doc) => doc.getPage(0).setCropBox(40, 60, 500, 400));
    const [content] = await pageContents(
      await applySignatureBlock(cropped, {
        kit,
        closing: "",
        signerName: "Jordan Avery",
        signerTitle: "",
        showFirm: false,
        showLogo: false,
        date: "",
        pageIndex: 0,
        side: "left",
        fromBottom: 72,
      }),
    );
    expect(content).toContain("1 0 0 1 40 60 cm");
  });

  it("sizes the cover to the page as the reader sees it", async () => {
    const out = await PDFDocument.load(
      await applyCoverPage(await sideways(90), {
        kit,
        layout: "classic",
        title: "Bundle",
        subtitle: "",
        preparedFor: "",
        reference: "",
        date: "",
      }),
    );
    expect(out.getPage(0).getSize()).toEqual({ width: 600, height: 800 });
  });
});

describe("making room for the letterhead", () => {
  async function tightDocument(): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText("Title at the very top", { x: 20, y: 585, size: 12, font });
    // pdf-lib grows the stored rectangle by half the border on each side.
    doc.getForm().createTextField("name").addToPage(page, { x: 50, y: 500, width: 100, height: 20 });
    return doc.save();
  }
  const fieldRect = async (bytes: Uint8Array) => {
    const doc = await PDFDocument.load(bytes);
    const rect = doc.getForm().getTextField("name").acroField.getWidgets()[0].getRectangle();
    return [rect.x, rect.y, rect.width, rect.height].map((n) => Math.round(n * 100) / 100);
  };

  it("shrinks the page's own content into the space the letterhead leaves", async () => {
    const out = await applyLetterhead(await tightDocument(), { kit, layout: "classic", makeRoom: true });
    const [content] = await pageContents(out);
    // 600pt page: content fits between 46 (contact line) and 538 (under the rule).
    expect(content).toContain("q 0.82 0 0 0.82 36 46 cm");
    // The letterhead itself is drawn after the shrunk content, at full size.
    expect(content.indexOf("q 0.82")).toBeLessThan(content.lastIndexOf("1 0 0 1 0 0 cm"));
  });

  it("moves form fields with the content", async () => {
    const out = await applyLetterhead(await tightDocument(), { kit, layout: "classic", makeRoom: true });
    expect(await fieldRect(out)).toEqual([76.59, 455.59, 82.82, 17.22]);
  });

  it("leaves the content alone unless asked", async () => {
    const out = await applyLetterhead(await tightDocument(), { kit, layout: "classic" });
    expect((await pageContents(out))[0]).not.toContain("0.82");
    expect(await fieldRect(out)).toEqual([49.5, 499.5, 101, 21]);
  });

  it("shrinks a sideways scan along the edge the reader sees as the top", async () => {
    const doc = await PDFDocument.load(await tightDocument());
    doc.getPage(0).setRotation({ type: "degrees" as never, angle: 90 });
    const out = await applyLetterhead(await doc.save(), { kit, layout: "band", makeRoom: true });
    const [content] = await pageContents(out);
    // Seen as 600 wide by 400 tall: room is 46..348, so the scale is 302/400.
    expect(content).toMatch(/q 0\.755 0 0 0\.755 [\d.]+ [\d.]+ cm/);
  });
});

describe("the firm's own letterhead", () => {
  const toDataUrl = (bytes: Uint8Array, type: string) =>
    `data:${type};base64,${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))}`;

  async function designedLetterhead(size: [number, number] = [400, 600]): Promise<string> {
    const doc = await PDFDocument.create();
    const page = doc.addPage(size);
    page.drawText("DESIGNED HEADER", { x: 20, y: size[1] - 30, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
    return toDataUrl(await doc.save(), "application/pdf");
  }
  async function written(): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 600]);
    page.drawText("Body", { x: 20, y: 300, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
    return doc.save();
  }
  const ownKit = async (): Promise<BrandKit> => ({
    ...EMPTY_BRAND_KIT,
    ownLetterheadDataUrl: await designedLetterhead(),
  });

  it("places the uploaded PDF behind the page's own content, with no other kit details", async () => {
    const out = await applyLetterhead(await written(), { kit: await ownKit(), layout: "own" });
    const [content] = await pageContents(out);
    const background = content.search(/\/Page-\d+ Do/);
    expect(background).toBeGreaterThanOrEqual(0);
    expect(background).toBeLessThan(content.indexOf(drawn("Body")));
    // Same shape as the page: one placement, no clipping.
    expect(content).not.toContain("re W n");
  });

  it("keeps header at the top and footer at the bottom on a page of another shape", async () => {
    const tall = await PDFDocument.create();
    tall.addPage([400, 700]);
    const [content] = await pageContents(
      await applyLetterhead(await tall.save(), { kit: await ownKit(), layout: "own" }),
    );
    expect(content.match(/re W n/g)).toHaveLength(2);
    expect(content).toContain("0 350 400 350 re W n q 1 0 0 1 0 100 cm");
    expect(content).toContain("0 0 400 350 re W n q 1 0 0 1 0 0 cm");
  });

  it("accepts an image letterhead", async () => {
    const [content] = await pageContents(
      await applyLetterhead(await written(), {
        kit: { ...EMPTY_BRAND_KIT, ownLetterheadDataUrl: PNG },
        layout: "own",
      }),
    );
    expect(content).toMatch(/\/Image-\d+ Do/);
  });

  it("makes room using the header and footer heights from the kit", async () => {
    const kit = { ...(await ownKit()), ownLetterheadTop: 120, ownLetterheadBottom: 60 };
    const [content] = await pageContents(
      await applyLetterhead(await written(), { kit, layout: "own", makeRoom: true }),
    );
    // 600pt page, room 60..480: scale 0.7.
    expect(content).toContain("q 0.7 0 0 0.7 60 60 cm");
  });

  it("asks for the file when none was uploaded", async () => {
    await expect(applyLetterhead(await written(), { kit, layout: "own" })).rejects.toThrow(/Upload/);
  });

  it("builds templates on the uploaded letterhead", async () => {
    const out = await buildLetter({
      kit: { ...(await ownKit()), signerName: "Jordan Avery" },
      layout: "own",
      paper: "a4",
      date: "5 December 2026",
      recipient: "Ms A. Client",
      subject: "Your matter",
      body: "Thank you for your instructions.",
      closing: "Yours sincerely,",
    });
    const [content] = await pageContents(out);
    expect(content).toMatch(/\/Page-\d+ Do/);
    expect(content).toContain(drawn("Thank you for your instructions."));
  });
});

describe("registration details", () => {
  const withDetails: BrandKit = {
    ...kit,
    details: [
      { label: "VAT no.", value: "GB 123 4567 89" },
      { label: "", value: "Regulated by the SRA" },
      { label: "Unused", value: " " },
    ],
  };

  it("joins the filled-in details into one line", () => {
    expect(detailsLine(withDetails)).toBe("VAT no. GB 123 4567 89  ·  Regulated by the SRA");
    expect(detailsLine(kit)).toBe("");
  });

  it("prints them at the foot of the letterhead", async () => {
    const [content] = await pageContents(
      await applyLetterhead(await blankPdf(1), { kit: withDetails, layout: "classic" }),
    );
    expect(content).toContain(drawn("VAT no. GB 123 4567 89"));
    expect(content).toContain(drawn("12 King Street, Leeds"));
  });

  it("keeps a saved kit to valid details and a supported letterhead file", () => {
    const cleaned = sanitizeBrandKit({
      details: [...Array(9).fill({ label: "A", value: "B" }), "junk"],
      ownLetterheadDataUrl: "data:text/html;base64,AAAA",
      ownLetterheadTop: 9999,
    });
    expect(cleaned.details).toHaveLength(6);
    expect(cleaned.ownLetterheadDataUrl).toBeNull();
    expect(cleaned.ownLetterheadTop).toBe(400);
    expect(sanitizeBrandKit({}).details).toEqual([]);
  });
});
