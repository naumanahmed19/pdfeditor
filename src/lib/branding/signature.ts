import type { PDFPage } from "pdf-lib";
import type { BrandKit } from "../brandKit";
import {
  BrandingError,
  HAIRLINE,
  INK,
  MUTED,
  assertDrawable,
  drawUpright,
  fitInside,
  loadBrandAssets,
  loadDocument,
  stampBrandProperties,
  type BrandAssets,
} from "./draw";

export interface SignatureBlockContent {
  /** e.g. "Yours sincerely,"; empty to leave it off. */
  closing: string;
  signerName: string;
  signerTitle: string;
  showFirm: boolean;
  showLogo: boolean;
  /** Already formatted for display; empty to leave the date off. */
  date: string;
}

export interface SignatureBlockOptions extends SignatureBlockContent {
  kit: BrandKit;
  /** 0-based page to place the block on. */
  pageIndex: number;
  side: "left" | "right";
  /** Distance of the block's bottom edge from the page bottom, in points. */
  fromBottom: number;
}

const LINE_WIDTH = 190;
const SIGNING_SPACE = 40;

export function assertSignatureText(assets: BrandAssets, content: SignatureBlockContent): void {
  if (!content.signerName.trim()) throw new BrandingError("Enter the name of the person signing.");
  assertDrawable(assets.bold, { "signer name": content.signerName });
  assertDrawable(assets.regular, {
    closing: content.closing,
    "signer title": content.signerTitle,
    "firm name": assets.kit.firmName,
    date: content.date,
  });
}

/** Height the block needs, so callers can check it fits. */
export function signatureBlockHeight(assets: BrandAssets, content: SignatureBlockContent): number {
  let height = SIGNING_SPACE + 14;
  if (content.closing.trim()) height += 18;
  if (content.signerTitle.trim()) height += 13;
  if (content.showFirm && assets.kit.firmName.trim()) height += 13;
  if (content.date.trim()) height += 13;
  if (content.showLogo && assets.logo) height += 34;
  return height;
}

/**
 * Draw the block with its top edge at `top`, growing downward. Shared with the
 * letter template. Returns the y of the block's bottom edge.
 */
export function drawSignatureBlock(
  page: PDFPage,
  assets: BrandAssets,
  content: SignatureBlockContent,
  x: number,
  top: number,
): number {
  let y = top;
  const closing = content.closing.trim();
  if (closing) {
    y -= 11;
    page.drawText(closing, { x, y, size: 11, font: assets.regular, color: INK });
    y -= 7;
  }
  // Room to sign by hand or to drop a signature image on top.
  y -= SIGNING_SPACE;
  page.drawLine({ start: { x, y }, end: { x: x + LINE_WIDTH, y }, thickness: 0.75, color: HAIRLINE });
  y -= 14;
  page.drawText(content.signerName.trim(), { x, y, size: 11, font: assets.bold, color: INK });
  const title = content.signerTitle.trim();
  if (title) {
    y -= 13;
    page.drawText(title, { x, y, size: 9.5, font: assets.regular, color: MUTED });
  }
  const firm = content.showFirm ? assets.kit.firmName.trim() : "";
  if (firm) {
    y -= 13;
    page.drawText(firm, { x, y, size: 9.5, font: assets.bold, color: assets.accent });
  }
  const date = content.date.trim();
  if (date) {
    y -= 13;
    page.drawText(date, { x, y, size: 9.5, font: assets.regular, color: MUTED });
  }
  if (content.showLogo && assets.logo) {
    const size = fitInside(assets.logo, 90, 26);
    y -= 8 + size.height;
    page.drawImage(assets.logo, { x, y, width: size.width, height: size.height });
  }
  return y;
}

/** Place a signature block on one page of the document. */
export async function applySignatureBlock(
  bytes: Uint8Array,
  opts: SignatureBlockOptions,
): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  const assets = await loadBrandAssets(doc, opts.kit);
  assertSignatureText(assets, opts);
  const pages = doc.getPages();
  const page = pages[Math.min(Math.max(0, opts.pageIndex), pages.length - 1)];
  if (!page) throw new BrandingError("This document has no pages.");
  const blockHeight = signatureBlockHeight(assets, opts);
  const margin = 56;
  drawUpright(page, ({ width, height }) => {
    const x = opts.side === "left" ? margin : width - margin - LINE_WIDTH;
    const top = Math.min(height - 24, Math.max(24, opts.fromBottom) + blockHeight);
    drawSignatureBlock(page, assets, opts, x, top);
  });
  stampBrandProperties(doc, opts.kit);
  return doc.save();
}
