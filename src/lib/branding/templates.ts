import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import { isBrandKitEmpty, type BrandKit } from "../brandKit";
import {
  A4,
  BrandingError,
  HAIRLINE,
  INK,
  MUTED,
  assertDrawable,
  drawAligned,
  loadBrandAssets,
  setDocumentProperties,
  stampBrandProperties,
  wrapText,
  type BrandAssets,
} from "./draw";
import {
  assertLetterheadText,
  drawLetterhead,
  type LetterheadBounds,
  type LetterheadLayout,
} from "./letterhead";
import {
  assertSignatureText,
  drawSignatureBlock,
  signatureBlockHeight,
  type SignatureBlockContent,
} from "./signature";

export type PaperSize = "a4" | "letter";
const PAPER: Record<PaperSize, [number, number]> = { a4: A4, letter: [612, 792] };
const MARGIN = 64;
const ZEBRA = rgb(0.965, 0.965, 0.972);
const FIELD_FILL = rgb(0.985, 0.985, 0.99);

interface TemplateBase {
  kit: BrandKit;
  layout: LetterheadLayout;
  paper: PaperSize;
}

/** A new document whose every page carries the letterhead. */
async function startDocument(base: TemplateBase) {
  const own = base.layout === "own";
  if (!own && isBrandKitEmpty(base.kit)) {
    throw new BrandingError("Add a firm name or a logo to your brand kit first.");
  }
  const doc = await PDFDocument.create();
  const assets = await loadBrandAssets(doc, base.kit, { ownLetterhead: own });
  if (!own) assertLetterheadText(assets);
  const state = { page: null as unknown as PDFPage, bounds: null as unknown as LetterheadBounds, y: 0 };
  const newPage = () => {
    state.page = doc.addPage(PAPER[base.paper]);
    state.bounds = drawLetterhead(state.page, assets, base.layout);
    state.y = state.bounds.top - 22;
  };
  newPage();
  /** Start a new page unless `needed` points still fit above the footer. */
  const ensure = (needed: number, onBreak?: () => void) => {
    if (state.y - needed >= state.bounds.bottom + 8) return;
    newPage();
    onBreak?.();
  };
  const finish = (title: string) => {
    stampBrandProperties(doc, base.kit);
    setDocumentProperties(doc, { title });
    return doc.save();
  };
  return { doc, assets, state, ensure, finish, width: PAPER[base.paper][0] };
}

// ---------------------------------------------------------------------------
// Letter
// ---------------------------------------------------------------------------

export interface LetterContent extends TemplateBase {
  /** Already formatted for display. */
  date: string;
  /** Name and address, one line each. */
  recipient: string;
  subject: string;
  body: string;
  closing: string;
}

export async function buildLetter(content: LetterContent): Promise<Uint8Array> {
  const { assets, state, ensure, finish, width } = await startDocument(content);
  const signature: SignatureBlockContent = {
    closing: content.closing,
    signerName: content.kit.signerName.trim() || content.kit.firmName.trim(),
    signerTitle: content.kit.signerTitle,
    showFirm: Boolean(content.kit.signerName.trim()),
    showLogo: false,
    date: "",
  };
  if (!content.body.trim()) throw new BrandingError("Write the body of the letter.");
  assertSignatureText(assets, signature);
  assertDrawable(assets.regular, {
    date: content.date,
    recipient: content.recipient,
    body: content.body,
  });
  assertDrawable(assets.bold, { subject: content.subject });

  const textWidth = width - MARGIN * 2;
  const line = (text: string, size: number, bold = false, leading = size + 5) => {
    ensure(leading);
    state.y -= size;
    if (text) {
      state.page.drawText(text, {
        x: MARGIN,
        y: state.y,
        size,
        font: bold ? assets.bold : assets.regular,
        color: INK,
      });
    }
    state.y -= leading - size;
  };

  if (content.date.trim()) {
    line(content.date.trim(), 11);
    state.y -= 14;
  }
  for (const recipientLine of content.recipient.split("\n").map((l) => l.trim()).filter(Boolean)) {
    line(recipientLine, 11);
  }
  state.y -= 16;
  if (content.subject.trim()) {
    for (const subjectLine of wrapText(assets.bold, content.subject.trim(), 11.5, textWidth)) {
      line(subjectLine, 11.5, true);
    }
    state.y -= 8;
  }
  for (const bodyLine of wrapText(assets.regular, content.body.trim(), 11, textWidth)) {
    // Blank lines are paragraph breaks: a smaller gap than a full line.
    if (bodyLine) line(bodyLine, 11, false, 16);
    else state.y -= 9;
  }
  state.y -= 18;
  ensure(signatureBlockHeight(assets, signature));
  drawSignatureBlock(state.page, assets, signature, MARGIN, state.y);
  return finish(content.subject.trim() || "Letter");
}

// ---------------------------------------------------------------------------
// Invoice
// ---------------------------------------------------------------------------

export interface InvoiceItem {
  description: string;
  quantity: number;
  rate: number;
}

export interface InvoiceContent extends TemplateBase {
  number: string;
  date: string;
  dueDate: string;
  /** Name and address, one line each. */
  client: string;
  /** Symbol or code placed before amounts, e.g. "$", "£", "EUR ". */
  currency: string;
  items: InvoiceItem[];
  taxLabel: string;
  /** Percent, e.g. 20 for 20%. */
  taxRate: number;
  notes: string;
}

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function invoiceTotals(
  items: InvoiceItem[],
  taxRate: number,
): { subtotal: number; tax: number; total: number } {
  const subtotal = cents(items.reduce((sum, item) => sum + cents(item.quantity * item.rate), 0));
  const tax = cents((subtotal * Math.max(0, taxRate)) / 100);
  return { subtotal, tax, total: cents(subtotal + tax) };
}

export function formatMoney(value: number, currency: string): string {
  const [whole, fraction] = Math.abs(value).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${value < 0 ? "-" : ""}${currency}${grouped}.${fraction}`;
}

const formatQuantity = (value: number) => String(cents(value));

export async function buildInvoice(content: InvoiceContent): Promise<Uint8Array> {
  const items = content.items.filter((item) => item.description.trim());
  if (!items.length) throw new BrandingError("Add at least one invoice line with a description.");
  if (items.some((i) => !Number.isFinite(i.quantity) || !Number.isFinite(i.rate))) {
    throw new BrandingError("Quantities and rates must be numbers.");
  }
  const { assets, state, ensure, finish, width } = await startDocument(content);
  assertDrawable(assets.regular, {
    "invoice number": content.number,
    date: content.date,
    "due date": content.dueDate,
    client: content.client,
    currency: content.currency,
    "tax label": content.taxLabel,
    notes: content.notes,
    "line description": items.map((i) => i.description).join("\n"),
  });

  const right = width - MARGIN;
  const columns = { quantity: right - 190, rate: right - 100, amount: right };
  const descriptionWidth = columns.quantity - 50 - MARGIN - 8;

  // Title and reference block.
  state.y -= 26;
  state.page.drawText("INVOICE", { x: MARGIN, y: state.y, size: 26, font: assets.bold, color: assets.accent });
  const meta: Array<[string, string]> = [
    ["Invoice no.", content.number.trim()],
    ["Date", content.date.trim()],
    ["Due", content.dueDate.trim()],
  ];
  let metaY = state.y + 14;
  for (const [label, value] of meta.filter(([, v]) => v)) {
    drawAligned(state.page, label, { x: right - 96, y: metaY, size: 9, font: assets.regular, color: MUTED, align: "right" });
    drawAligned(state.page, value, { x: right, y: metaY, size: 9.5, font: assets.bold, color: INK, align: "right" });
    metaY -= 14;
  }
  state.y = Math.min(state.y, metaY) - 22;

  const clientLines = content.client.split("\n").map((l) => l.trim()).filter(Boolean);
  if (clientLines.length) {
    state.page.drawText("BILL TO", { x: MARGIN, y: state.y, size: 7.5, font: assets.bold, color: MUTED });
    state.y -= 15;
    clientLines.forEach((clientLine, index) => {
      state.page.drawText(clientLine, {
        x: MARGIN,
        y: state.y,
        size: 10.5,
        font: index === 0 ? assets.bold : assets.regular,
        color: INK,
      });
      state.y -= 14;
    });
    state.y -= 12;
  }

  const tableHeader = () => {
    const height = 22;
    state.y -= height;
    state.page.drawRectangle({ x: MARGIN, y: state.y, width: right - MARGIN, height, color: assets.accent });
    const y = state.y + 7.5;
    const head = { size: 8.5, font: assets.bold, color: assets.onAccent };
    drawAligned(state.page, "DESCRIPTION", { ...head, x: MARGIN + 8, y });
    drawAligned(state.page, "QTY", { ...head, x: columns.quantity, y, align: "right" });
    drawAligned(state.page, "RATE", { ...head, x: columns.rate, y, align: "right" });
    drawAligned(state.page, "AMOUNT", { ...head, x: columns.amount - 8, y, align: "right" });
  };
  ensure(22 + 24);
  tableHeader();

  items.forEach((item, index) => {
    const lines = wrapText(assets.regular, item.description.trim(), 10, descriptionWidth);
    const height = lines.length * 13 + 10;
    ensure(height, tableHeader);
    state.y -= height;
    if (index % 2 === 1) {
      state.page.drawRectangle({ x: MARGIN, y: state.y, width: right - MARGIN, height, color: ZEBRA });
    }
    let textY = state.y + height - 16;
    const cell = { size: 10, font: assets.regular, color: INK };
    for (const descriptionLine of lines) {
      state.page.drawText(descriptionLine, { ...cell, x: MARGIN + 8, y: textY });
      textY -= 13;
    }
    const y = state.y + height - 16;
    drawAligned(state.page, formatQuantity(item.quantity), { ...cell, x: columns.quantity, y, align: "right" });
    drawAligned(state.page, formatMoney(item.rate, content.currency), { ...cell, x: columns.rate, y, align: "right" });
    drawAligned(state.page, formatMoney(cents(item.quantity * item.rate), content.currency), {
      ...cell,
      x: columns.amount - 8,
      y,
      align: "right",
    });
  });
  state.page.drawLine({
    start: { x: MARGIN, y: state.y },
    end: { x: right, y: state.y },
    thickness: 0.75,
    color: HAIRLINE,
  });

  // Totals.
  const totals = invoiceTotals(items, content.taxRate);
  ensure(86);
  state.y -= 20;
  const totalRow = (label: string, value: number, strong = false) => {
    const size = strong ? 12.5 : 10;
    drawAligned(state.page, label, {
      x: columns.rate,
      y: state.y,
      size,
      font: strong ? assets.bold : assets.regular,
      color: strong ? INK : MUTED,
      align: "right",
    });
    drawAligned(state.page, formatMoney(value, content.currency), {
      x: columns.amount - 8,
      y: state.y,
      size,
      font: strong ? assets.bold : assets.regular,
      color: strong ? assets.accent : INK,
      align: "right",
    });
    state.y -= strong ? 22 : 16;
  };
  totalRow("Subtotal", totals.subtotal);
  if (content.taxRate > 0) {
    totalRow(`${content.taxLabel.trim() || "Tax"} (${cents(content.taxRate)}%)`, totals.tax);
  }
  state.page.drawLine({
    start: { x: columns.quantity - 30, y: state.y + 10 },
    end: { x: right, y: state.y + 10 },
    thickness: 1,
    color: assets.accent,
  });
  state.y -= 8;
  totalRow("Total due", totals.total, true);

  if (content.notes.trim()) {
    const noteLines = wrapText(assets.regular, content.notes.trim(), 9.5, right - MARGIN);
    ensure(30 + noteLines.length * 13);
    state.y -= 12;
    state.page.drawText("NOTES", { x: MARGIN, y: state.y, size: 7.5, font: assets.bold, color: MUTED });
    state.y -= 15;
    for (const noteLine of noteLines) {
      ensure(13);
      state.page.drawText(noteLine, { x: MARGIN, y: state.y, size: 9.5, font: assets.regular, color: INK });
      state.y -= 13;
    }
  }
  return finish(`Invoice ${content.number.trim()}`.trim());
}

// ---------------------------------------------------------------------------
// Fillable form
// ---------------------------------------------------------------------------

export interface FormContent extends TemplateBase {
  title: string;
  intro: string;
  /**
   * One field per line. "# Heading" starts a section, "[ ] Label" is a tick
   * box, and a label ending in "+" gets a tall multi-line box.
   */
  fields: string;
}

export type FormLine =
  | { kind: "heading"; label: string }
  | { kind: "checkbox"; label: string }
  | { kind: "text"; label: string; multiline: boolean };

export function parseFormFields(source: string): FormLine[] {
  const lines: FormLine[] = [];
  for (const raw of source.split("\n")) {
    const text = raw.trim();
    if (!text) continue;
    if (text.startsWith("#")) {
      const label = text.replace(/^#+\s*/, "");
      if (label) lines.push({ kind: "heading", label });
    } else if (/^\[\s?\]/.test(text)) {
      const label = text.replace(/^\[\s?\]\s*/, "");
      if (label) lines.push({ kind: "checkbox", label });
    } else if (text.endsWith("+")) {
      const label = text.slice(0, -1).trim();
      if (label) lines.push({ kind: "text", label, multiline: true });
    } else {
      lines.push({ kind: "text", label: text, multiline: false });
    }
  }
  return lines;
}

export async function buildForm(content: FormContent): Promise<Uint8Array> {
  const lines = parseFormFields(content.fields);
  if (!lines.some((l) => l.kind !== "heading")) {
    throw new BrandingError("List at least one field for the form.");
  }
  if (!content.title.trim()) throw new BrandingError("Give the form a title.");
  const { doc, assets, state, ensure, finish, width } = await startDocument(content);
  assertDrawable(assets.bold, {
    title: content.title,
    "section heading": lines.filter((l) => l.kind === "heading").map((l) => l.label).join("\n"),
  });
  assertDrawable(assets.regular, {
    introduction: content.intro,
    "field label": lines.filter((l) => l.kind !== "heading").map((l) => l.label).join("\n"),
  });

  const form = doc.getForm();
  const fieldWidth = width - MARGIN * 2;
  const usedNames = new Set<string>();
  const fieldName = (label: string) => {
    const base = label.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "field";
    let name = base;
    for (let n = 2; usedNames.has(name); n++) name = `${base}_${n}`;
    usedNames.add(name);
    return name;
  };

  state.y -= 20;
  for (const titleLine of wrapText(assets.bold, content.title.trim(), 20, fieldWidth)) {
    state.page.drawText(titleLine, { x: MARGIN, y: state.y, size: 20, font: assets.bold, color: INK });
    state.y -= 25;
  }
  if (content.intro.trim()) {
    state.y -= 2;
    for (const introLine of wrapText(assets.regular, content.intro.trim(), 10, fieldWidth)) {
      state.page.drawText(introLine, { x: MARGIN, y: state.y, size: 10, font: assets.regular, color: MUTED });
      state.y -= 14;
    }
  }
  state.y -= 10;

  for (const line of lines) {
    if (line.kind === "heading") {
      ensure(60);
      state.y -= 22;
      state.page.drawText(line.label.toUpperCase(), {
        x: MARGIN,
        y: state.y,
        size: 9,
        font: assets.bold,
        color: assets.accent,
      });
      state.y -= 6;
      state.page.drawLine({
        start: { x: MARGIN, y: state.y },
        end: { x: width - MARGIN, y: state.y },
        thickness: 0.75,
        color: assets.accent,
      });
      state.y -= 4;
    } else if (line.kind === "checkbox") {
      ensure(26);
      state.y -= 22;
      const box = form.createCheckBox(fieldName(line.label));
      box.addToPage(state.page, {
        x: MARGIN,
        y: state.y,
        width: 12,
        height: 12,
        borderWidth: 0.75,
        borderColor: MUTED,
        backgroundColor: FIELD_FILL,
      });
      state.page.drawText(line.label, {
        x: MARGIN + 20,
        y: state.y + 2.5,
        size: 10,
        font: assets.regular,
        color: INK,
      });
    } else {
      const boxHeight = line.multiline ? 64 : 22;
      ensure(boxHeight + 26);
      state.y -= 20;
      state.page.drawText(line.label, { x: MARGIN, y: state.y, size: 8.5, font: assets.regular, color: MUTED });
      state.y -= boxHeight + 5;
      const field = form.createTextField(fieldName(line.label));
      if (line.multiline) field.enableMultiline();
      field.addToPage(state.page, {
        x: MARGIN,
        y: state.y,
        width: fieldWidth,
        height: boxHeight,
        borderWidth: 0.75,
        borderColor: HAIRLINE,
        backgroundColor: FIELD_FILL,
        font: assets.regular,
      });
      field.setFontSize(10);
    }
  }
  return finish(content.title.trim());
}
