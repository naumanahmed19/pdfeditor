/**
 * The interface languages PickPDF ships, and how the system language picks
 * one. Kept free of i18next so it can be unit-tested and read at boot.
 */

export interface UiLanguage {
  /** BCP 47 tag, also the locale file name in `src/i18n/locales/`. */
  code: string;
  /** The language's own name, shown in the picker regardless of UI language. */
  nativeName: string;
  /** Text direction. Only "ltr" languages ship until the layout is mirrored. */
  dir: "ltr" | "rtl";
}

export const UI_LANGUAGES: readonly UiLanguage[] = [
  { code: "en", nativeName: "English", dir: "ltr" },
  { code: "es", nativeName: "Español", dir: "ltr" },
  { code: "pt-BR", nativeName: "Português (Brasil)", dir: "ltr" },
  { code: "fr", nativeName: "Français", dir: "ltr" },
  { code: "de", nativeName: "Deutsch", dir: "ltr" },
  { code: "it", nativeName: "Italiano", dir: "ltr" },
  { code: "ru", nativeName: "Русский", dir: "ltr" },
  { code: "ja", nativeName: "日本語", dir: "ltr" },
  { code: "ko", nativeName: "한국어", dir: "ltr" },
  // Simplified Chinese; zh-TW / zh-HK systems also land here until a
  // Traditional Chinese translation ships.
  { code: "zh-CN", nativeName: "简体中文", dir: "ltr" },
];

export const FALLBACK_LANGUAGE = "en";

/** "system" follows the OS / browser language; anything else is a fixed choice. */
export type LanguagePreference = "system" | string;

export const LANGUAGE_PREFERENCE_KEY = "pdfwb.language";

/**
 * Picks the first supported language from an ordered list of locale tags
 * (`navigator.languages`). Exact matches win ("pt-BR" → "pt-BR"), then the
 * base language ("es-MX" → "es"), then a regional variant of the same base
 * ("pt-PT" → "pt-BR" when only that ships). Falls back to English.
 */
export function resolveSystemLanguage(
  preferred: readonly string[] | undefined,
  supported: readonly UiLanguage[] = UI_LANGUAGES,
): string {
  const codes = supported.map((l) => l.code);
  const lower = codes.map((c) => c.toLowerCase());
  for (const raw of preferred ?? []) {
    const tag = raw.trim().toLowerCase().replace(/_/g, "-");
    if (!tag) continue;
    const exact = lower.indexOf(tag);
    if (exact >= 0) return codes[exact];
    const base = tag.split("-")[0];
    const baseIndex = lower.indexOf(base);
    if (baseIndex >= 0) return codes[baseIndex];
    const variant = lower.findIndex((c) => c.split("-")[0] === base);
    if (variant >= 0) return codes[variant];
  }
  return FALLBACK_LANGUAGE;
}

/** Turns a stored preference into the language to show. */
export function resolveLanguage(
  preference: LanguagePreference | null | undefined,
  systemLanguages: readonly string[] | undefined,
): string {
  if (preference && preference !== "system") {
    if (UI_LANGUAGES.some((l) => l.code === preference)) return preference;
  }
  return resolveSystemLanguage(systemLanguages);
}

export function systemLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  if (navigator.languages?.length) return navigator.languages;
  return navigator.language ? [navigator.language] : [];
}

export function readLanguagePreference(): LanguagePreference {
  try {
    return localStorage.getItem(LANGUAGE_PREFERENCE_KEY) || "system";
  } catch {
    return "system";
  }
}

export function writeLanguagePreference(preference: LanguagePreference) {
  try {
    if (preference === "system") localStorage.removeItem(LANGUAGE_PREFERENCE_KEY);
    else localStorage.setItem(LANGUAGE_PREFERENCE_KEY, preference);
  } catch {
    // Storage can be unavailable (private mode, extension contexts); the
    // choice then lasts for this session only.
  }
}
