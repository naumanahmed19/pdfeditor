import { useSyncExternalStore } from "react";

/**
 * The firm's brand kit: set once, reused by every branding tool. Stored on
 * this device only, like the rest of PickPDF's settings; it can be exported
 * to a file and imported on another computer.
 */
export type BrandFont = "sans" | "serif";

/** A registration line such as "VAT no." / "GB 123 4567 89". */
export interface BrandDetail {
  label: string;
  value: string;
}

export interface BrandKit {
  firmName: string;
  /** Short line under or beside the name, e.g. "Solicitors & Notaries". */
  tagline: string;
  /** One line for page footers: address, phone, website. */
  contactLine: string;
  /** Hex colour for names, rules and bands, e.g. "#1d4ed8". */
  accentColor: string;
  /** PNG or JPEG as a data URL, or null when no logo is set. */
  logoDataUrl: string | null;
  font: BrandFont;
  /** Default signatory for signature blocks and letters. */
  signerName: string;
  signerTitle: string;
  /** Write the firm into Author / Company whenever a branding tool is applied. */
  stampProperties: boolean;
  /** Show the firm's logo and name in the app's title bar. */
  whiteLabel: boolean;
  /** Company number, VAT number, regulator: a small line at the foot of the letterhead. */
  details: BrandDetail[];
  /** The firm's existing letterhead (PDF, PNG or JPEG) as a data URL, or null. */
  ownLetterheadDataUrl: string | null;
  /** Points the uploaded letterhead's own header and footer occupy. */
  ownLetterheadTop: number;
  ownLetterheadBottom: number;
}

export const EMPTY_BRAND_KIT: BrandKit = {
  firmName: "",
  tagline: "",
  contactLine: "",
  accentColor: "#1d4ed8",
  logoDataUrl: null,
  font: "sans",
  signerName: "",
  signerTitle: "",
  stampProperties: true,
  whiteLabel: false,
  details: [],
  ownLetterheadDataUrl: null,
  ownLetterheadTop: 110,
  ownLetterheadBottom: 60,
};

export const BRAND_KIT_STORAGE_KEY = "pickpdf.brandKit.v1";
/** Keeps the saved kit well inside the browser's storage quota. */
export const MAX_LOGO_BYTES = 1_000_000;
/** The uploaded letterhead file; larger than a logo, still inside the quota. */
export const MAX_LETTERHEAD_BYTES = 1_500_000;
export const MAX_DETAILS = 6;
const MAX_TEXT_LENGTH = 200;
const LETTERHEAD_DATA_URL = /^data:(application\/pdf|image\/png|image\/jpeg);base64,[A-Za-z0-9+/]+=*$/;
const LOGO_DATA_URL = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const FILE_MARKER = "pickpdf-brand-kit";

export function isSupportedLogo(dataUrl: string): boolean {
  return LOGO_DATA_URL.test(dataUrl);
}

export function isSupportedLetterhead(dataUrl: string): boolean {
  return LETTERHEAD_DATA_URL.test(dataUrl);
}

/** The registration details as one footer line, e.g. "VAT no. GB 123 · Company no. 0456". */
export function detailsLine(kit: BrandKit): string {
  return kit.details
    .filter((detail) => detail.value.trim())
    .map((detail) => [detail.label.trim(), detail.value.trim()].filter(Boolean).join(" "))
    .join("  \u00b7  ");
}

/** True when the kit has nothing a branding tool could draw. */
export function isBrandKitEmpty(kit: BrandKit): boolean {
  return !kit.firmName.trim() && !kit.contactLine.trim() && !kit.logoDataUrl;
}

/** Coerce anything read from storage or a file into a valid kit. */
export function sanitizeBrandKit(value: unknown): BrandKit {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v.slice(0, MAX_TEXT_LENGTH) : "");
  const flag = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const points = (v: unknown, fallback: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(400, Math.max(0, Math.round(v))) : fallback;
  const details = (Array.isArray(raw.details) ? raw.details : [])
    .filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === "object")
    .slice(0, MAX_DETAILS)
    .map((d) => ({ label: text(d.label).slice(0, 40), value: text(d.value).slice(0, 80) }));
  return {
    firmName: text(raw.firmName),
    tagline: text(raw.tagline),
    contactLine: text(raw.contactLine),
    accentColor:
      typeof raw.accentColor === "string" && HEX_COLOR.test(raw.accentColor)
        ? raw.accentColor
        : EMPTY_BRAND_KIT.accentColor,
    logoDataUrl:
      typeof raw.logoDataUrl === "string" && isSupportedLogo(raw.logoDataUrl)
        ? raw.logoDataUrl
        : null,
    font: raw.font === "serif" ? "serif" : "sans",
    signerName: text(raw.signerName),
    signerTitle: text(raw.signerTitle),
    stampProperties: flag(raw.stampProperties, EMPTY_BRAND_KIT.stampProperties),
    whiteLabel: flag(raw.whiteLabel, EMPTY_BRAND_KIT.whiteLabel),
    details,
    ownLetterheadDataUrl:
      typeof raw.ownLetterheadDataUrl === "string" && isSupportedLetterhead(raw.ownLetterheadDataUrl)
        ? raw.ownLetterheadDataUrl
        : null,
    ownLetterheadTop: points(raw.ownLetterheadTop, EMPTY_BRAND_KIT.ownLetterheadTop),
    ownLetterheadBottom: points(raw.ownLetterheadBottom, EMPTY_BRAND_KIT.ownLetterheadBottom),
  };
}

type KitStorage = Pick<Storage, "getItem" | "setItem">;

export function loadBrandKit(storage: KitStorage = localStorage): BrandKit {
  try {
    const stored = storage.getItem(BRAND_KIT_STORAGE_KEY);
    return stored ? sanitizeBrandKit(JSON.parse(stored)) : { ...EMPTY_BRAND_KIT };
  } catch {
    return { ...EMPTY_BRAND_KIT };
  }
}

/** Returns false when the kit could not be stored (quota, private mode). */
export function saveBrandKit(kit: BrandKit, storage: KitStorage = localStorage): boolean {
  try {
    storage.setItem(BRAND_KIT_STORAGE_KEY, JSON.stringify(sanitizeBrandKit(kit)));
    return true;
  } catch {
    return false;
  }
}

/** The kit as a file a colleague can import. */
export function serializeBrandKit(kit: BrandKit): string {
  return JSON.stringify({ format: FILE_MARKER, version: 1, kit: sanitizeBrandKit(kit) }, null, 2);
}

/** Parse an exported kit; throws when the file is not a PickPDF brand kit. */
export function parseBrandKitFile(text: string): BrandKit {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("This file is not a PickPDF brand kit.");
  }
  const file = parsed as { format?: unknown; kit?: unknown } | null;
  if (!file || file.format !== FILE_MARKER || typeof file.kit !== "object") {
    throw new Error("This file is not a PickPDF brand kit.");
  }
  return sanitizeBrandKit(file.kit);
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ---------------------------------------------------------------------------
// Shared, reactive copy: the branding screen edits it and the title bar reads
// it for white-labelling.
// ---------------------------------------------------------------------------

let current: BrandKit | null = null;
const listeners = new Set<() => void>();

function snapshot(): BrandKit {
  if (!current) current = loadBrandKit();
  return current;
}

/** Replace the kit. Returns false when it could not be saved on this device. */
export function setBrandKit(next: BrandKit): boolean {
  current = sanitizeBrandKit(next);
  const saved = saveBrandKit(current);
  listeners.forEach((listener) => listener());
  return saved;
}

export function updateBrandKit(patch: Partial<BrandKit>): boolean {
  return setBrandKit({ ...snapshot(), ...patch });
}

/** Drop the in-memory copy so the next read comes from storage (tests). */
export function resetBrandKitCache(): void {
  current = null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useBrandKit(): BrandKit {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
