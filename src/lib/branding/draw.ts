import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  StandardFonts,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type PDFRef,
  type RGB,
} from "pdf-lib";
import { dataUrlToBytes, type BrandKit } from "../brandKit";
import { hexToRgb01 } from "../utils";

/** A problem the user can fix (missing field, undrawable character). */
export class BrandingError extends Error {}

/** The firm's uploaded letterhead, embedded and ready to place on a page. */
export interface OwnLetterhead {
  ref: PDFRef;
  kind: "image" | "page";
  width: number;
  height: number;
}

export interface BrandAssets {
  kit: BrandKit;
  regular: PDFFont;
  bold: PDFFont;
  logo: PDFImage | null;
  accent: RGB;
  /** Text colour that stays legible on top of the accent colour. */
  onAccent: RGB;
  /** Only loaded when a tool asks for it, so other tools don't carry its weight. */
  own: OwnLetterhead | null;
}

export const INK = rgb(0.09, 0.09, 0.11);
export const MUTED = rgb(0.38, 0.38, 0.42);
export const HAIRLINE = rgb(0.82, 0.82, 0.85);
export const WHITE = rgb(1, 1, 1);

export const A4: [number, number] = [595.28, 841.89];

export function ink(hex: string): RGB {
  const { r, g, b } = hexToRgb01(hex);
  return rgb(r, g, b);
}

/** White on dark accents, near-black on light ones (WCAG relative luminance). */
export function readableOn(hex: string): RGB {
  const { r, g, b } = hexToRgb01(hex);
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.45 ? INK : WHITE;
}

/** The store hands tools a decrypted working copy; see pdftools `load`. */
export function loadDocument(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes);
}

async function loadOwnLetterhead(doc: PDFDocument, dataUrl: string): Promise<OwnLetterhead> {
  const data = dataUrlToBytes(dataUrl);
  try {
    if (dataUrl.startsWith("data:application/pdf")) {
      const [page] = await doc.embedPdf(data, [0]);
      return { ref: page.ref, kind: "page", width: page.width, height: page.height };
    }
    const image = dataUrl.startsWith("data:image/png")
      ? await doc.embedPng(data)
      : await doc.embedJpg(data);
    return { ref: image.ref, kind: "image", width: image.width, height: image.height };
  } catch {
    throw new BrandingError(
      "Your letterhead file could not be read. Upload it again in Brand kit as a PDF, PNG or JPEG.",
    );
  }
}

export async function loadBrandAssets(
  doc: PDFDocument,
  kit: BrandKit,
  opts: { ownLetterhead?: boolean } = {},
): Promise<BrandAssets> {
  const serif = kit.font === "serif";
  const regular = await doc.embedFont(serif ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const bold = await doc.embedFont(
    serif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold,
  );
  let logo: PDFImage | null = null;
  if (kit.logoDataUrl) {
    const data = dataUrlToBytes(kit.logoDataUrl);
    logo = kit.logoDataUrl.startsWith("data:image/png")
      ? await doc.embedPng(data)
      : await doc.embedJpg(data);
  }
  return {
    kit,
    regular,
    bold,
    logo,
    accent: ink(kit.accentColor),
    onAccent: readableOn(kit.accentColor),
    own:
      opts.ownLetterhead && kit.ownLetterheadDataUrl
        ? await loadOwnLetterhead(doc, kit.ownLetterheadDataUrl)
        : null,
  };
}

/**
 * Reject text the built-in fonts cannot draw. pdf-lib would otherwise throw a
 * cryptic encoding error, or the page would carry the wrong glyphs.
 */
export function assertDrawable(font: PDFFont, fields: Record<string, string>): void {
  const supported = new Set(font.getCharacterSet());
  for (const [label, text] of Object.entries(fields)) {
    for (const char of text) {
      if (char === "\n" || char === "\r" || char === "\t") continue;
      if (!supported.has(char.codePointAt(0)!)) {
        throw new BrandingError(
          `The ${label} contains "${char}", which the built-in fonts can't draw yet. Use Latin characters for now.`,
        );
      }
    }
  }
}

/** Largest size that fits a box while keeping the image's proportions. */
export function fitInside(
  image: { width: number; height: number },
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
  return { width: image.width * scale, height: image.height * scale };
}

/** Word-wrap to a width. Blank lines in the input stay as paragraph breaks. */
export function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    const words = paragraph.split(/[ \t]+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }
    let line = "";
    for (let word of words) {
      // A single word wider than the line is broken across lines.
      while (font.widthOfTextAtSize(word, size) > maxWidth && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > maxWidth) cut--;
        if (line) lines.push(line);
        lines.push(word.slice(0, cut));
        line = "";
        word = word.slice(cut);
      }
      const candidate = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Shorten text with an ellipsis until it fits. */
export function fitText(font: PDFFont, text: string, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && font.widthOfTextAtSize(`${text.slice(0, cut)}...`, size) > maxWidth) cut--;
  return `${text.slice(0, cut).trimEnd()}...`;
}

export type Align = "left" | "center" | "right";

/** Draw one line anchored at `x` by its left edge, centre or right edge. */
export function drawAligned(
  page: PDFPage,
  text: string,
  opts: { x: number; y: number; size: number; font: PDFFont; color: RGB; align?: Align },
): void {
  if (!text) return;
  const width = opts.font.widthOfTextAtSize(text, opts.size);
  const x =
    opts.align === "center" ? opts.x - width / 2 : opts.align === "right" ? opts.x - width : opts.x;
  page.drawText(text, { x, y: opts.y, size: opts.size, font: opts.font, color: opts.color });
}

export function formatDate(date: Date = new Date()): string {
  return date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

/** The page as a reader sees it: upright, with the origin at its bottom-left. */
export interface PageFrame {
  width: number;
  height: number;
}

/** Size of the visible page area once its rotation flag is applied. */
export function visibleSize(page: PDFPage): PageFrame {
  const box = page.getCropBox();
  const quarter = (((page.getRotation().angle % 360) + 360) % 360) / 90;
  return quarter % 2 === 1
    ? { width: box.height, height: box.width }
    : { width: box.width, height: box.height };
}

/**
 * Draw on an existing page in the reader's coordinates. Scans and landscape
 * exports often carry a rotation flag or a cropped area that doesn't start at
 * the corner; drawing in raw page space would land sideways or off the edge.
 */
export function drawUpright<T>(page: PDFPage, draw: (frame: PageFrame) => T): T {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...uprightMatrix(page)));
  try {
    return draw(visibleSize(page));
  } finally {
    page.pushOperators(popGraphicsState());
  }
}

/** PDF matrix [a b c d e f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Matrix = [number, number, number, number, number, number];

/** Maps the reader's upright coordinates onto raw page space. */
function uprightMatrix(page: PDFPage): Matrix {
  const box = page.getCropBox();
  const quarter = Math.round((((page.getRotation().angle % 360) + 360) % 360) / 90) % 4;
  return quarter === 1
    ? [0, 1, -1, 0, box.x + box.width, box.y]
    : quarter === 2
      ? [-1, 0, 0, -1, box.x + box.width, box.y + box.height]
      : quarter === 3
        ? [0, -1, 1, 0, box.x, box.y + box.height]
        : [1, 0, 0, 1, box.x, box.y];
}

/** The transform that applies `inner` first, then `outer`. */
function compose(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [g, h, i, j, k, l] = inner;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/**
 * Place the firm's own letterhead behind everything else on the page. It is
 * scaled to the page width; on a page of a different shape the top half stays
 * at the top and the bottom half at the bottom, so header and footer both sit
 * where they belong without being stretched.
 */
export function drawBehind(page: PDFPage, own: OwnLetterhead): void {
  const { width, height } = visibleSize(page);
  const n = (value: number) => +value.toFixed(4);
  page.node.normalize();
  const name = String(page.node.newXObject(own.kind === "image" ? "Image" : "Page", own.ref));
  const scale = width / own.width;
  const scaledHeight = own.height * scale;
  // An image fills a unit square; an embedded page keeps its own point size.
  const place = (y: number) =>
    own.kind === "image"
      ? `q ${n(width)} 0 0 ${n(scaledHeight)} 0 ${n(y)} cm ${name} Do Q`
      : `q ${n(scale)} 0 0 ${n(scale)} 0 ${n(y)} cm ${name} Do Q`;
  const half = n(height / 2);
  const body =
    Math.abs(scaledHeight - height) < 0.5
      ? place(0)
      : [
          `q 0 ${half} ${n(width)} ${half} re W n ${place(height - scaledHeight)} Q`,
          `q 0 0 ${n(width)} ${half} re W n ${place(0)} Q`,
        ].join("\n");
  const context = page.doc.context;
  const ref = context.register(
    context.stream(`q ${uprightMatrix(page).map(n).join(" ")} cm\n${body}\nQ\n`),
  );
  const contents = page.node.Contents();
  if (contents instanceof PDFArray) contents.insert(0, ref);
  else page.node.addContentStream(ref);
}

const COORDINATE_KEYS = ["Rect", "QuadPoints", "Vertices", "L", "InkList", "CL"];

/** Move the x,y pairs of an annotation's coordinate array, nested lists included. */
function moveCoordinates(array: PDFArray, matrix: Matrix): void {
  const [a, b, c, d, e, f] = matrix;
  for (let i = 0; i < array.size(); i++) {
    const item = array.lookup(i);
    if (item instanceof PDFArray) {
      moveCoordinates(item, matrix);
      continue;
    }
    const next = array.lookup(i + 1);
    if (item instanceof PDFNumber && next instanceof PDFNumber) {
      const x = item.asNumber();
      const y = next.asNumber();
      array.set(i, PDFNumber.of(a * x + c * y + e));
      array.set(i + 1, PDFNumber.of(b * x + d * y + f));
      i++;
    }
  }
}

/**
 * Shrink what is already on the page, keeping its proportions, into the band
 * between `bottom` and `top` (reader's coordinates). Form fields, links and
 * comments move with it. Call before drawing anything new on the page.
 */
export function shrinkContentBetween(page: PDFPage, bottom: number, top: number): void {
  const frame = visibleSize(page);
  const scale = (top - bottom) / frame.height;
  if (!(scale > 0) || scale >= 1) return;
  const upright = uprightMatrix(page);
  const fit: Matrix = [scale, 0, 0, scale, (frame.width * (1 - scale)) / 2, bottom];
  const matrix = compose(upright, compose(fit, invert(upright)));

  const context = page.doc.context;
  page.node.normalize();
  const start = context.register(context.stream(`q ${matrix.map((n) => +n.toFixed(5)).join(" ")} cm\n`));
  const end = context.register(context.stream("Q\n"));
  page.node.wrapContentStreams(start, end);

  const annots = page.node.Annots();
  for (let i = 0; i < (annots?.size() ?? 0); i++) {
    const annot = annots!.lookupMaybe(i, PDFDict);
    if (!annot) continue;
    for (const key of COORDINATE_KEYS) {
      const value = annot.lookup(PDFName.of(key));
      if (value instanceof PDFArray) moveCoordinates(value, matrix);
    }
  }
}

/** Pages a tool should touch: null/undefined means every page. */
export function targetPages(doc: PDFDocument, pages?: number[] | null): PDFPage[] {
  const all = doc.getPages();
  if (!pages) return all;
  return pages.filter((i) => i >= 0 && i < all.length).map((i) => all[i]);
}

export interface DocumentProperties {
  author?: string;
  company?: string;
  title?: string;
  subject?: string;
  keywords?: string;
}

export function setDocumentProperties(doc: PDFDocument, props: DocumentProperties): void {
  if (props.title?.trim()) doc.setTitle(props.title.trim());
  if (props.subject?.trim()) doc.setSubject(props.subject.trim());
  if (props.keywords?.trim()) {
    doc.setKeywords(props.keywords.split(",").map((k) => k.trim()).filter(Boolean));
  }
  if (props.author?.trim()) doc.setAuthor(props.author.trim());
  if (props.company?.trim()) {
    // "Company" is the de-facto custom Info key Office and Acrobat show.
    // Setting the author first guarantees the Info dictionary exists.
    if (!props.author?.trim()) doc.setAuthor(doc.getAuthor() ?? "");
    const info = doc.context.lookup(doc.context.trailerInfo.Info);
    if (info && "set" in info && typeof info.set === "function") {
      (info as { set: (key: PDFName, value: PDFHexString) => void }).set(
        PDFName.of("Company"),
        PDFHexString.fromText(props.company.trim()),
      );
    }
  }
}

/** The firm as author and company, when the kit asks for it. */
export function stampBrandProperties(doc: PDFDocument, kit: BrandKit): void {
  if (!kit.stampProperties) return;
  const firm = kit.firmName.trim();
  const author = kit.signerName.trim() || firm;
  if (!author && !firm) return;
  setDocumentProperties(doc, { author, company: firm });
}
