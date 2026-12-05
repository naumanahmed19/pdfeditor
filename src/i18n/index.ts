/**
 * UI translation. English is bundled and initialised synchronously on import,
 * so any component (and any test) that imports from here renders English text
 * with no setup. Other languages are separate chunks, loaded on demand.
 *
 * Usage: `const { t } = useTranslation(); t("settings.title")`.
 * English strings live in `locales/en.json`, the source of truth for keys.
 */
import i18next from "i18next";
import { initReactI18next, Trans, useTranslation } from "react-i18next";
import { useSyncExternalStore } from "react";
import en from "./locales/en.json";
import {
  FALLBACK_LANGUAGE,
  type LanguagePreference,
  readLanguagePreference,
  resolveLanguage,
  systemLanguages,
  UI_LANGUAGES,
  writeLanguagePreference,
} from "./languages";

export { Trans, useTranslation };
export { UI_LANGUAGES, type LanguagePreference } from "./languages";

const loaders = import.meta.glob<{ default: Record<string, unknown> }>([
  "./locales/*.json",
  "!./locales/en.json",
]);

void i18next.use(initReactI18next).init({
  lng: FALLBACK_LANGUAGE,
  fallbackLng: FALLBACK_LANGUAGE,
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false }, // React already escapes.
  returnNull: false,
  initAsync: false,
});

async function ensureLoaded(code: string) {
  if (i18next.hasResourceBundle(code, "translation")) return;
  const load = loaders[`./locales/${code}.json`];
  if (!load) return;
  const mod = await load();
  i18next.addResourceBundle(code, "translation", mod.default, true, true);
}

function applyDocumentLanguage(code: string) {
  if (typeof document === "undefined") return;
  const lang = UI_LANGUAGES.find((l) => l.code === code);
  document.documentElement.lang = code;
  document.documentElement.dir = lang?.dir ?? "ltr";
}

let preference: LanguagePreference = FALLBACK_LANGUAGE;
const listeners = new Set<() => void>();

async function applyPreference(next: LanguagePreference) {
  preference = next;
  listeners.forEach((l) => l());
  const code = resolveLanguage(next, systemLanguages());
  try {
    await ensureLoaded(code);
  } catch (e) {
    console.warn(`[i18n] could not load "${code}", staying on English`, e);
    return;
  }
  // A later choice may have superseded this one while the chunk loaded.
  if (preference !== next) return;
  await i18next.changeLanguage(code);
  applyDocumentLanguage(code);
}

/** Reads the saved choice (default: follow the system) and applies it. */
export function initLanguage() {
  const stored = readLanguagePreference();
  void applyPreference(stored);
  if (typeof window !== "undefined") {
    // The OS/browser language can change while the app is open.
    window.addEventListener("languagechange", () => {
      if (preference === "system") void applyPreference("system");
    });
  }
}

export function setLanguagePreference(next: LanguagePreference) {
  writeLanguagePreference(next);
  void applyPreference(next);
}

/** The saved choice ("system" or a language code), for the Settings picker. */
export function useLanguagePreference(): LanguagePreference {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => preference,
  );
}

/** The language the system would pick, for the "System (…)" picker label. */
export function systemLanguageName(): string {
  const code = resolveLanguage("system", systemLanguages());
  return UI_LANGUAGES.find((l) => l.code === code)?.nativeName ?? code;
}

export default i18next;
