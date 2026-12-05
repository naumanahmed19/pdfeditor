import type { PDFPage } from "pdf-lib";
import type { BrandKit } from "../brandKit";
import {
  A4,
  BrandingError,
  INK,
  MUTED,
  WHITE,
  assertDrawable,
  drawAligned,
  fitInside,
  fitText,
  loadBrandAssets,
  loadDocument,
  setDocumentProperties,
  stampBrandProperties,
  visibleSize,
  wrapText,
  type Align,
  type BrandAssets,
} from "./draw";

export type CoverLayout = "classic" | "band" | "minimal";

export const COVER_LAYOUTS: Array<{ id: CoverLayout; label: string; hint: string }> = [
  { id: "classic", label: "Classic", hint: "Accent bar down the left edge" },
  { id: "band", label: "Color band", hint: "Title on a block of your accent colour" },
  { id: "minimal", label: "Minimal", hint: "Everything centred, lots of white space" },
];

export interface CoverContent {
  layout: CoverLayout;
  title: string;
  subtitle: string;
  preparedFor: string;
  reference: string;
  /** Already formatted for display. */
  date: string;
}

export interface CoverOptions extends CoverContent {
  kit: BrandKit;
}

function metaRows(content: CoverContent): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["PREPARED FOR", content.preparedFor.trim()],
    ["REFERENCE", content.reference.trim()],
    ["DATE", content.date.trim()],
  ];
  return rows.filter(([, value]) => value);
}

function drawMeta(
  page: PDFPage,
  assets: BrandAssets,
  content: CoverContent,
  x: number,
  topY: number,
  maxWidth: number,
  align: Align,
): void {
  let y = topY;
  for (const [label, value] of metaRows(content)) {
    drawAligned(page, label, { x, y, size: 7.5, font: assets.bold, color: MUTED, align });
    drawAligned(page, fitText(assets.regular, value, 11.5, maxWidth), {
      x,
      y: y - 15,
      size: 11.5,
      font: assets.regular,
      color: INK,
      align,
    });
    y -= 42;
  }
}

function drawFooter(page: PDFPage, assets: BrandAssets, x: number, maxWidth: number, align: Align) {
  const firm = assets.kit.firmName.trim();
  const contact = assets.kit.contactLine.trim();
  drawAligned(page, fitText(assets.bold, firm, 10, maxWidth), {
    x,
    y: contact ? 54 : 44,
    size: 10,
    font: assets.bold,
    color: INK,
    align,
  });
  drawAligned(page, fitText(assets.regular, contact, 8.5, maxWidth), {
    x,
    y: 40,
    size: 8.5,
    font: assets.regular,
    color: MUTED,
    align,
  });
}

/** Draw the cover onto a blank page. */
export function drawCover(page: PDFPage, assets: BrandAssets, content: CoverContent): void {
  const { width, height } = page.getSize();
  const title = content.title.trim();
  const subtitle = content.subtitle.trim();
  const { logo } = assets;

  if (content.layout === "minimal") {
    const cx = width / 2;
    const maxWidth = width - 144;
    let y = height * 0.7;
    if (logo) {
      const size = fitInside(logo, 180, 70);
      page.drawImage(logo, { x: cx - size.width / 2, y, width: size.width, height: size.height });
    }
    y -= 64;
    for (const line of wrapText(assets.bold, title, 26, maxWidth)) {
      drawAligned(page, line, { x: cx, y, size: 26, font: assets.bold, color: INK, align: "center" });
      y -= 32;
    }
    page.drawLine({
      start: { x: cx - 30, y: y + 8 },
      end: { x: cx + 30, y: y + 8 },
      thickness: 2,
      color: assets.accent,
    });
    y -= 16;
    for (const line of wrapText(assets.regular, subtitle, 13, maxWidth)) {
      drawAligned(page, line, { x: cx, y, size: 13, font: assets.regular, color: MUTED, align: "center" });
      y -= 18;
    }
    drawMeta(page, assets, content, cx, Math.min(y - 40, height * 0.36), maxWidth, "center");
    drawFooter(page, assets, cx, maxWidth, "center");
    return;
  }

  if (content.layout === "band") {
    const left = 56;
    const maxWidth = width - left * 2;
    const bandHeight = height * 0.44;
    const bandY = height - bandHeight;
    page.drawRectangle({ x: 0, y: bandY, width, height: bandHeight, color: assets.accent });
    if (logo) {
      const size = fitInside(logo, 150, 50);
      const pad = 8;
      page.drawRectangle({
        x: left - pad,
        y: height - 56 - size.height - pad,
        width: size.width + pad * 2,
        height: size.height + pad * 2,
        color: WHITE,
      });
      page.drawImage(logo, {
        x: left,
        y: height - 56 - size.height,
        width: size.width,
        height: size.height,
      });
    }
    const titleLines = wrapText(assets.bold, title, 30, maxWidth);
    const subtitleLines = subtitle ? wrapText(assets.regular, subtitle, 14, maxWidth) : [];
    // Stack the title block upward from the bottom of the band.
    let y = bandY + 36 + subtitleLines.length * 19 + (titleLines.length - 1) * 36;
    for (const line of titleLines) {
      page.drawText(line, { x: left, y, size: 30, font: assets.bold, color: assets.onAccent });
      y -= 36;
    }
    y += 12;
    for (const line of subtitleLines) {
      page.drawText(line, { x: left, y, size: 14, font: assets.regular, color: assets.onAccent });
      y -= 19;
    }
    drawMeta(page, assets, content, left, bandY - 56, maxWidth, "left");
    drawFooter(page, assets, left, maxWidth, "left");
    return;
  }

  // Classic.
  const bar = 14;
  const left = bar + 48;
  const maxWidth = width - left - 56;
  page.drawRectangle({ x: 0, y: 0, width: bar, height, color: assets.accent });
  if (logo) {
    const size = fitInside(logo, 170, 60);
    page.drawImage(logo, {
      x: left,
      y: height - 64 - size.height,
      width: size.width,
      height: size.height,
    });
  }
  let y = height * 0.6;
  page.drawRectangle({ x: left, y: y + 40, width: 56, height: 3, color: assets.accent });
  for (const line of wrapText(assets.bold, title, 30, maxWidth)) {
    page.drawText(line, { x: left, y, size: 30, font: assets.bold, color: INK });
    y -= 36;
  }
  y += 10;
  for (const line of wrapText(assets.regular, subtitle, 14, maxWidth)) {
    page.drawText(line, { x: left, y, size: 14, font: assets.regular, color: MUTED });
    y -= 19;
  }
  drawMeta(page, assets, content, left, Math.min(y - 44, height * 0.36), maxWidth, "left");
  drawFooter(page, assets, left, maxWidth, "left");
}

function assertCoverText(assets: BrandAssets, content: CoverContent): void {
  if (!content.title.trim()) throw new BrandingError("Give the cover page a title.");
  assertDrawable(assets.bold, { title: content.title, "firm name": assets.kit.firmName });
  assertDrawable(assets.regular, {
    subtitle: content.subtitle,
    "prepared for": content.preparedFor,
    reference: content.reference,
    date: content.date,
    "contact line": assets.kit.contactLine,
  });
}

/** Insert a branded cover as the first page, sized like the document's first page. */
export async function applyCoverPage(bytes: Uint8Array, opts: CoverOptions): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  const assets = await loadBrandAssets(doc, opts.kit);
  assertCoverText(assets, opts);
  // Match what the reader sees of page 1, not its raw (possibly rotated) box.
  const first = doc.getPageCount() ? visibleSize(doc.getPage(0)) : null;
  const page = doc.insertPage(0, first ? [first.width, first.height] : A4);
  drawCover(page, assets, opts);
  stampBrandProperties(doc, opts.kit);
  if (!doc.getTitle()) setDocumentProperties(doc, { title: opts.title });
  return doc.save();
}
