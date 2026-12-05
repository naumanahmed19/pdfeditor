import { degrees } from "pdf-lib";
import type { BrandKit } from "../brandKit";
import {
  BrandingError,
  assertDrawable,
  drawAligned,
  drawUpright,
  fitInside,
  loadBrandAssets,
  loadDocument,
  stampBrandProperties,
  targetPages,
} from "./draw";

export const STAMP_LABELS = [
  "CONFIDENTIAL",
  "APPROVED",
  "RECEIVED",
  "PAID",
  "DRAFT",
  "COPY",
  "FINAL",
] as const;

export type StampCorner = "top-right" | "top-left" | "bottom-right" | "bottom-left";

export interface StampOptions {
  kit: BrandKit;
  label: string;
  showFirm: boolean;
  /** Already formatted for display; empty to leave the date off. */
  date: string;
  corner: StampCorner;
  pages?: number[] | null;
}

/** A bordered office stamp: label, firm name and date in the accent colour. */
export async function applyBrandStamp(bytes: Uint8Array, opts: StampOptions): Promise<Uint8Array> {
  const label = opts.label.trim().toUpperCase();
  if (!label) throw new BrandingError("Choose or type the stamp wording.");
  const doc = await loadDocument(bytes);
  const assets = await loadBrandAssets(doc, opts.kit);
  const firm = opts.showFirm ? opts.kit.firmName.trim() : "";
  const date = opts.date.trim();
  assertDrawable(assets.bold, { "stamp wording": label });
  assertDrawable(assets.regular, { "firm name": firm, date });

  const labelSize = 15;
  const detailSize = 8;
  const details = [firm, date].filter(Boolean);
  const padX = 12;
  const padY = 9;
  const contentWidth = Math.max(
    assets.bold.widthOfTextAtSize(label, labelSize),
    ...details.map((line) => assets.regular.widthOfTextAtSize(line, detailSize)),
  );
  const boxWidth = contentWidth + padX * 2;
  const boxHeight = padY * 2 + labelSize + details.length * (detailSize + 4);
  const margin = 36;

  for (const page of targetPages(doc, opts.pages)) drawUpright(page, ({ width, height }) => {
    const x = opts.corner.endsWith("left") ? margin : width - margin - boxWidth;
    const y = opts.corner.startsWith("top") ? height - margin - boxHeight : margin;
    // A heavy outer frame with a fine inner one reads as an ink stamp.
    page.drawRectangle({
      x,
      y,
      width: boxWidth,
      height: boxHeight,
      borderColor: assets.accent,
      borderWidth: 1.6,
      opacity: 0,
      borderOpacity: 0.9,
    });
    page.drawRectangle({
      x: x + 3,
      y: y + 3,
      width: boxWidth - 6,
      height: boxHeight - 6,
      borderColor: assets.accent,
      borderWidth: 0.5,
      opacity: 0,
      borderOpacity: 0.9,
    });
    const cx = x + boxWidth / 2;
    let lineY = y + boxHeight - padY - labelSize + 3;
    drawAligned(page, label, {
      x: cx,
      y: lineY,
      size: labelSize,
      font: assets.bold,
      color: assets.accent,
      align: "center",
    });
    for (const line of details) {
      lineY -= detailSize + 4;
      drawAligned(page, line, {
        x: cx,
        y: lineY,
        size: detailSize,
        font: assets.regular,
        color: assets.accent,
        align: "center",
      });
    }
  });
  stampBrandProperties(doc, opts.kit);
  return doc.save();
}

export type WatermarkKind = "text" | "logo";

export interface BrandWatermarkOptions {
  kit: BrandKit;
  kind: WatermarkKind;
  /** Used when kind is "text". */
  text: string;
  /** 0–1. */
  opacity: number;
  pages?: number[] | null;
}

/** A faint diagonal line of text, or the firm's logo, behind the page centre. */
export async function applyBrandWatermark(
  bytes: Uint8Array,
  opts: BrandWatermarkOptions,
): Promise<Uint8Array> {
  const doc = await loadDocument(bytes);
  const assets = await loadBrandAssets(doc, opts.kit);
  const opacity = Math.min(1, Math.max(0.02, opts.opacity));

  if (opts.kind === "logo") {
    if (!assets.logo) throw new BrandingError("Add a logo to your brand kit to use it as a watermark.");
    const logo = assets.logo;
    for (const page of targetPages(doc, opts.pages)) drawUpright(page, ({ width, height }) => {
      const size = fitInside(logo, width * 0.5, height * 0.3);
      page.drawImage(logo, {
        x: (width - size.width) / 2,
        y: (height - size.height) / 2,
        width: size.width,
        height: size.height,
        opacity,
      });
    });
  } else {
    const text = opts.text.trim();
    if (!text) throw new BrandingError("Type the watermark wording.");
    assertDrawable(assets.bold, { "watermark wording": text });
    for (const page of targetPages(doc, opts.pages)) drawUpright(page, ({ width, height }) => {
      const angle = Math.atan2(height, width);
      // Fill most of the diagonal, capped so short wording isn't enormous.
      const target = Math.hypot(width, height) * 0.72;
      const size = Math.min(72, target / assets.bold.widthOfTextAtSize(text, 1));
      const textWidth = assets.bold.widthOfTextAtSize(text, size);
      // Start so the text's visual centre lands on the page centre: back along
      // the baseline by half the width, and down by half the cap height.
      const capHalf = size * 0.35;
      page.drawText(text, {
        x: width / 2 - (textWidth / 2) * Math.cos(angle) + capHalf * Math.sin(angle),
        y: height / 2 - (textWidth / 2) * Math.sin(angle) - capHalf * Math.cos(angle),
        size,
        font: assets.bold,
        color: assets.accent,
        opacity,
        rotate: degrees((angle * 180) / Math.PI),
      });
    });
  }
  stampBrandProperties(doc, opts.kit);
  return doc.save();
}
