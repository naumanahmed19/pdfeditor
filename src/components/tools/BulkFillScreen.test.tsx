// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { TEMPLATES } from "../../lib/templates";
import { BulkFillScreen } from "./BulkFillScreen";

const pro = vi.hoisted(() => ({ source: null as "store" | "dev-preview" | null }));
const app = vi.hoisted(() => ({
  docName: "application.pdf",
  docBytes: null as Uint8Array | null,
  openBytes: vi.fn(async (_bytes: Uint8Array, _name: string) => "id"),
}));
const zip = vi.hoisted(() => ({
  name: "",
  files: [] as Array<{ name: string; data: Uint8Array }>,
}));

vi.mock("../../store", () => ({ useApp: () => app }));
vi.mock("../../lib/pro", () => ({
  canPreviewPro: false,
  setDevProPreview: vi.fn(),
  useProSource: () => pro.source,
}));
vi.mock("../../lib/utils", async (original) => ({
  ...(await original<typeof import("../../lib/utils")>()),
  downloadBytes: vi.fn(),
  downloadGeneratedZip: async (
    name: string,
    populate: (add: (name: string, data: Uint8Array) => void) => void | Promise<void>,
  ) => {
    zip.name = name;
    await populate((fileName, data) => zip.files.push({ name: fileName, data }));
  },
}));
// The PDFium engine is not loaded in unit tests; filling falls back to pdf-lib.
vi.mock("../../lib/pdfium", () => ({
  regenerateFormAppearances: async () => {
    throw new Error("PDFium not loaded");
  },
  flattenPdf: async () => {
    throw new Error("PDFium not loaded");
  },
}));

let formBytes: Uint8Array;
beforeAll(async () => {
  formBytes = await TEMPLATES.find((t) => t.id === "job-application")!.build();
});

beforeEach(() => {
  pro.source = null;
  app.docBytes = formBytes;
  app.openBytes.mockClear();
  zip.name = "";
  zip.files = [];
});
afterEach(cleanup);

const DATA = "Full Name\tEmail\tAvail Remote\nAda Lovelace\tada@x.io\tyes\nAlan Turing\talan@x.io\tno";

async function loadFormAndData() {
  render(<BulkFillScreen />);
  await waitFor(() => expect(screen.getByTestId("bulkfill-form").textContent).toContain("13 fields"));
  fireEvent.change(screen.getByLabelText("Paste spreadsheet cells"), { target: { value: DATA } });
  fireEvent.click(screen.getByRole("button", { name: "Use pasted data" }));
  await waitFor(() => expect(screen.getByTestId("bulkfill-data").textContent).toContain("2 rows"));
}

describe("BulkFillScreen", () => {
  it("lets a free user match columns and open one row, but locks creating the set", async () => {
    await loadFormAndData();
    expect(screen.getByTestId("pro-lock")).toBeTruthy();
    expect(screen.getByText(/3 of 13 fields matched/)).toBeTruthy();
    expect(screen.getByTestId("bulkfill-mapping").textContent).toContain("Ada Lovelace");

    const create = screen.getByTestId("bulkfill-generate") as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    expect(create.textContent).toContain("(Pro)");

    fireEvent.click(screen.getByRole("button", { name: "Open this row in the editor" }));
    await waitFor(() => expect(app.openBytes).toHaveBeenCalledTimes(1));
    const [bytes, name] = app.openBytes.mock.calls[0];
    expect(name).toBe("application-1.pdf");
    const filled = (await PDFDocument.load(bytes)).getForm();
    expect(filled.getTextField("full_name").getText()).toBe("Ada Lovelace");
    expect(zip.files).toHaveLength(0);
  });

  it("creates one filled PDF per row when Pro is unlocked", async () => {
    pro.source = "store";
    await loadFormAndData();
    expect(screen.queryByTestId("pro-lock")).toBeNull();

    fireEvent.change(screen.getByLabelText("File names"), { target: { value: "{full name}" } });
    fireEvent.click(screen.getByTestId("bulkfill-generate"));
    await waitFor(() => expect(screen.getByTestId("bulkfill-report")).toBeTruthy());

    expect(zip.name).toBe("application-filled.zip");
    expect(zip.files.map((file) => file.name)).toEqual(["Ada Lovelace.pdf", "Alan Turing.pdf"]);
    const second = (await PDFDocument.load(zip.files[1].data)).getForm();
    expect(second.getTextField("email").getText()).toBe("alan@x.io");
    expect(second.getCheckBox("avail_remote").isChecked()).toBe(false);
    expect(screen.getByTestId("bulkfill-report").textContent).toContain("without problems");
  });

  it("explains when the PDF has no fillable fields", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    app.docBytes = await doc.save();
    render(<BulkFillScreen />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("no fillable fields"));
  });
});
