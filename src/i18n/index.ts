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

type Messages = Record<string, unknown>;

/**
 * Each language is a folder of area files (`locales/<lang>/<area>.json`);
 * the file name is the key's first segment, so `settings.json` holds the
 * `settings.*` keys. Separate files keep parallel work from colliding.
 */
function bundle(files: Record<string, Messages>): Messages {
  const out: Messages = {};
  for (const [path, messages] of Object.entries(files)) {
    const area = path.split("/").pop()!.replace(/\.json$/, "");
    out[area] = messages;
  }
  return out;
}

const en = bundle(
  import.meta.glob<Messages>("./locales/en/*.json", { eager: true, import: "default" }),
);

const loaders = import.meta.glob<Messages>(
  ["./locales/*/*.json", "!./locales/en/*.json"],
  { import: "default" },
);

void i18next.use(initReactI18next).init({
  lng: FALLBACK_LANGUAGE,
  fallbackLng: FALLBACK_LANGUAGE,
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false }, // React already escapes.
  returnNull: false,
  initAsync: false,
});

/** Loads a language's files; false when none ship for it (or it's English). */
async function ensureLoaded(code: string): Promise<boolean> {
  if (i18next.hasResourceBundle(code, "translation")) return true;
  const prefix = `./locales/${code}/`;
  const paths = Object.keys(loaders).filter((p) => p.startsWith(prefix));
  if (!paths.length) return false;
  const files = await Promise.all(paths.map(async (p) => [p, await loaders[p]()] as const));
  i18next.addResourceBundle(code, "translation", bundle(Object.fromEntries(files)), true, true);
  return true;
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
  let code = resolveLanguage(next, systemLanguages());
  try {
    // A listed language with no files would otherwise show English text
    // under a non-English <html lang>, which mis-picks fonts and voices.
    if (!(await ensureLoaded(code))) code = FALLBACK_LANGUAGE;
  } catch (e) {
    console.warn(`[i18n] could not load "${code}", using English`, e);
    code = FALLBACK_LANGUAGE;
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
