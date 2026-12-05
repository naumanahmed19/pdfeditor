import type { PDFPage } from "pdf-lib";
import { detailsLine, isBrandKitEmpty, type BrandKit } from "../brandKit";
import {
  BrandingError,
  MUTED,
  WHITE,
  assertDrawable,
  drawAligned,
  drawBehind,
  drawUpright,
  fitInside,
  fitText,
  loadBrandAssets,
  loadDocument,
  shrinkContentBetween,
  stampBrandProperties,
  visibleSize,
  targetPages,
  type BrandAssets,
  type PageFrame,
} from "./draw";

export type LetterheadLayout = "classic" | "centered" | "band" | "own";

export const LETTERHEAD_LAYOUTS: Array<{ id: LetterheadLayout; label: string; hint: string }> = [
  { id: "classic", label: "Classic", hint: "Logo and name on the left, tagline on the right" },
  { id: "centered", label: "Centered", hint: "Logo and name centred above a rule" },
  { id: "band", label: "Color band", hint: "A band of your accent colour across the top" },
  { id: "own", label: "Your own", hint: "The letterhead file you uploaded in Brand kit" },
];

export interface LetterheadOptions {
  kit: BrandKit;
  layout: LetterheadLayout;
  /** 0-based pages to stamp; null/undefined = every page. */
  pages?: number[] | null;
  /** Shrink each stamped page's own content so the letterhead never covers it. */
  makeRoom?: boolean;
}

const SIDE = 36;
const TOP = 18;
const LOGO_H = 24;
const LOGO_MAX_W = 120;
const NAME_SIZE = 13;
const TAGLINE_SIZE = 8.5;
const CONTACT_SIZE = 8.5;
const DETAILS_SIZE = 7;
const DETAILS_GAP = 10;
const BAND_H = 38;

/** Where body content may start and end once the letterhead is on the page. */
export interface LetterheadBounds {
  top: number;
  bottom: number;
}

export function assertLetterheadText(assets: BrandAssets): void {
  const { kit } = assets;
  assertDrawable(assets.bold, { "firm name": kit.firmName });
  assertDrawable(assets.regular, {
    tagline: kit.tagline,
    "contact line": kit.contactLine,
    "registration details": detailsLine(kit),
  });
}

/** Where the letterhead leaves room for content on a page of this size. */
export function letterheadBounds(
  assets: BrandAssets,
  layout: LetterheadLayout,
  frame: PageFrame,
): LetterheadBounds {
  const { kit } = assets;
  if (layout === "own") {
    return { top: frame.height - kit.ownLetterheadTop, bottom: kit.ownLetterheadBottom };
  }
  const footerLines = [kit.contactLine.trim(), detailsLine(kit)].filter(Boolean).length;
  const hasHeader = Boolean(assets.logo || assets.kit.firmName.trim());
  const top =
    layout === "band"
      ? frame.height - BAND_H - 14
      : hasHeader
        ? frame.height - TOP - LOGO_H - 6 - 14
        : frame.height - TOP;
  return { top, bottom: footerLines ? 46 + (footerLines - 1) * DETAILS_GAP : 36 };
}

/** Draw the letterhead on one page. Shared with the document templates. */
export function drawLetterhead(
  page: PDFPage,
  assets: BrandAssets,
  layout: LetterheadLayout,
  frame: PageFrame = page.getSize(),
): LetterheadBounds {
  const { kit, logo } = assets;
  if (layout === "own") {
    if (!assets.own) {
      throw new BrandingError("Upload your letterhead file in Brand kit to use the \"Your own\" layout.");
    }
    drawBehind(page, assets.own);
    return letterheadBounds(assets, layout, frame);
  }
  const { width, height } = frame;
  const firmName = kit.firmName.trim();
  const tagline = kit.tagline.trim();
  const contact = kit.contactLine.trim();
  const logoSize = logo ? fitInside(logo, LOGO_MAX_W, LOGO_H) : null;

  if (layout === "band") {
    const bandY = height - BAND_H;
    page.drawRectangle({ x: 0, y: bandY, width, height: BAND_H, color: assets.accent });
    let x = SIDE;
    if (logo && logoSize) {
      // A white chip keeps any logo legible on the accent colour.
      const pad = 3;
      page.drawRectangle({
        x: x - pad,
        y: bandY + (BAND_H - logoSize.height) / 2 - pad,
        width: logoSize.width + pad * 2,
        height: logoSize.height + pad * 2,
        color: WHITE,
      });
      page.drawImage(logo, {
        x,
        y: bandY + (BAND_H - logoSize.height) / 2,
        width: logoSize.width,
        height: logoSize.height,
      });
      x += logoSize.width + 12;
    }
    const taglineWidth = tagline ? assets.regular.widthOfTextAtSize(tagline, TAGLINE_SIZE) : 0;
    if (firmName) {
      page.drawText(fitText(assets.bold, firmName, NAME_SIZE, width - x - SIDE - taglineWidth - 12), {
        x,
        y: bandY + (BAND_H - NAME_SIZE) / 2 + 2,
        size: NAME_SIZE,
        font: assets.bold,
        color: assets.onAccent,
      });
    }
    drawAligned(page, tagline, {
      x: width - SIDE,
      y: bandY + (BAND_H - TAGLINE_SIZE) / 2 + 1.5,
      size: TAGLINE_SIZE,
      font: assets.regular,
      color: assets.onAccent,
      align: "right",
    });
  } else if (logo || firmName) {
    const rowBottom = height - TOP - LOGO_H;
    const nameWidth = firmName ? assets.bold.widthOfTextAtSize(firmName, NAME_SIZE) : 0;
    const gap = logoSize && firmName ? 10 : 0;
    const groupWidth = (logoSize?.width ?? 0) + gap + nameWidth;
    let x = layout === "centered" ? Math.max(SIDE, (width - groupWidth) / 2) : SIDE;
    if (logo && logoSize) {
      page.drawImage(logo, {
        x,
        y: rowBottom + (LOGO_H - logoSize.height) / 2,
        width: logoSize.width,
        height: logoSize.height,
      });
      x += logoSize.width + gap;
    }
    const taglineWidth =
      layout === "classic" && tagline ? assets.regular.widthOfTextAtSize(tagline, TAGLINE_SIZE) : 0;
    if (firmName) {
      page.drawText(fitText(assets.bold, firmName, NAME_SIZE, width - x - SIDE - taglineWidth - 12), {
        x,
        y: rowBottom + (LOGO_H - NAME_SIZE) / 2 + 2,
        size: NAME_SIZE,
        font: assets.bold,
        color: assets.accent,
      });
    }
    if (layout === "classic") {
      drawAligned(page, tagline, {
        x: width - SIDE,
        y: rowBottom + (LOGO_H - TAGLINE_SIZE) / 2 + 1.5,
        size: TAGLINE_SIZE,
        font: assets.regular,
        color: MUTED,
        align: "right",
      });
    }
    const ruleY = rowBottom - 6;
    page.drawLine({
      start: { x: SIDE, y: ruleY },
      end: { x: width - SIDE, y: ruleY },
      thickness: 1,
      color: assets.accent,
    });
  }

  const details = detailsLine(kit);
  if (contact || details) {
    if (layout === "band") {
      page.drawRectangle({ x: 0, y: 0, width, height: 4, color: assets.accent });
    }
    const base = layout === "band" ? 14 : 24;
    drawAligned(page, fitText(assets.regular, contact, CONTACT_SIZE, width - SIDE * 2), {
      x: width / 2,
      y: details ? base + DETAILS_GAP : base,
      size: CONTACT_SIZE,
      font: assets.regular,
      color: MUTED,
      align: "center",
    });
    // Registration details sit under the contact line, a little smaller.
    drawAligned(page, fitText(assets.regular, details, DETAILS_SIZE, width - SIDE * 2), {
      x: width / 2,
      y: base,
      size: DETAILS_SIZE,
      font: assets.regular,
      color: MUTED,
      align: "center",
    });
  }
  return letterheadBounds(assets, layout, frame);
}

/** Stamp the firm's logo, name and contact line onto the page margins. */
export async function applyLetterhead(
  bytes: Uint8Array,
  { kit, layout, pages, makeRoom }: LetterheadOptions,
): Promise<Uint8Array> {
  const own = layout === "own";
  if (!own && isBrandKitEmpty(kit)) {
    throw new BrandingError("Add a firm name, a logo or a contact line to your brand kit first.");
  }
  const doc = await loadDocument(bytes);
  const assets = await loadBrandAssets(doc, kit, { ownLetterhead: own });
  if (!own) assertLetterheadText(assets);
  for (const page of targetPages(doc, pages)) {
    if (makeRoom) {
      const room = letterheadBounds(assets, layout, visibleSize(page));
      shrinkContentBetween(page, room.bottom, room.top);
    }
    drawUpright(page, (frame) => drawLetterhead(page, assets, layout, frame));
  }
  stampBrandProperties(doc, kit);
  return doc.save();
}
