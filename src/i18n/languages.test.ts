import { describe, expect, it } from "vitest";
import { resolveLanguage, resolveSystemLanguage, UI_LANGUAGES, type UiLanguage } from "./languages";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const LOCALES_DIR = path.resolve(__dirname, "locales");

function loadLocale(code: string): Tree {
  const dir = path.join(LOCALES_DIR, code);
  const out: Tree = {};
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    out[file.replace(/\.json$/, "")] = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
  }
  return out;
}

const withPtBr: UiLanguage[] = [
  { code: "en", nativeName: "English", dir: "ltr" },
  { code: "es", nativeName: "Español", dir: "ltr" },
  { code: "pt-BR", nativeName: "Português (Brasil)", dir: "ltr" },
];

describe("resolveSystemLanguage", () => {
  it("matches a regional system locale to its base language", () => {
    expect(resolveSystemLanguage(["es-MX", "en-US"])).toBe("es");
  });

  it("walks the preference list in order", () => {
    expect(resolveSystemLanguage(["nl-NL", "es-ES", "en"])).toBe("es");
  });

  it("maps Chinese, Portuguese and other regional systems to a shipped variant", () => {
    expect(resolveSystemLanguage(["zh-TW"])).toBe("zh-CN");
    expect(resolveSystemLanguage(["pt-PT"])).toBe("pt-BR");
    expect(resolveSystemLanguage(["fr-CA"])).toBe("fr");
    expect(resolveSystemLanguage(["ja-JP"])).toBe("ja");
  });

  it("falls back to English for unsupported or empty lists", () => {
    expect(resolveSystemLanguage(["nl-NL", "sv-SE"])).toBe("en");
    expect(resolveSystemLanguage([])).toBe("en");
    expect(resolveSystemLanguage(undefined)).toBe("en");
  });

  it("prefers an exact regional match, then a sibling region", () => {
    expect(resolveSystemLanguage(["pt-BR"], withPtBr)).toBe("pt-BR");
    expect(resolveSystemLanguage(["pt-PT"], withPtBr)).toBe("pt-BR");
    expect(resolveSystemLanguage(["pt_br"], withPtBr)).toBe("pt-BR");
  });
});

describe("resolveLanguage", () => {
  it("uses a saved choice over the system language", () => {
    expect(resolveLanguage("es", ["en-US"])).toBe("es");
  });

  it("follows the system for 'system' or a no-longer-shipped choice", () => {
    expect(resolveLanguage("system", ["es-AR"])).toBe("es");
    expect(resolveLanguage("xx", ["es-AR"])).toBe("es");
    expect(resolveLanguage(null, ["en-GB"])).toBe("en");
  });
});

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [ck, cv] of flatten(v, key)) out.set(ck, cv);
  }
  return out;
}

const placeholders = (s: string) =>
  [...s.matchAll(/\{\{\s*(\w+)[^}]*\}\}|<(\w+)\s*\/?>/g)].map((m) => m[1] ?? m[2]).sort();

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/**
 * The keys a locale must have: English's non-plural keys as they are, and for
 * each English plural (`x_one` / `x_other`) exactly the forms that language
 * uses (Intl.PluralRules — what i18next selects with). Each expected key maps
 * to the English text whose placeholders it must keep.
 */
function expectedKeys(source: Map<string, string>, code: string): Map<string, string> {
  const categories = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
  const out = new Map<string, string>();
  for (const [key, text] of source) {
    const m = key.match(PLURAL_SUFFIX);
    if (!m) {
      out.set(key, text);
      continue;
    }
    if (m[1] !== "other") continue;
    const base = key.slice(0, -"_other".length);
    for (const cat of categories) {
      out.set(`${base}_${cat}`, source.get(`${base}_${cat}`) ?? text);
    }
  }
  return out;
}

describe("locale files", () => {
  const source = flatten(loadLocale("en"));
  const locales: Record<string, Tree> = Object.fromEntries(
    readdirSync(LOCALES_DIR)
      .filter((d) => d !== "en")
      .map((d) => [d, loadLocale(d)]),
  );

  it("ships a folder for every listed language", () => {
    expect(Object.keys(locales).sort()).toEqual(
      UI_LANGUAGES.map((l) => l.code).filter((c) => c !== "en").sort(),
    );
  });

  for (const [code, tree] of Object.entries(locales)) {
    const target = flatten(tree);
    const expected = expectedKeys(source, code);

    it(`${code} has the English keys, with its own plural forms`, () => {
      expect([...target.keys()].sort()).toEqual([...expected.keys()].sort());
    });

    it(`${code} keeps every placeholder and tag`, () => {
      for (const [key, english] of expected) {
        const text = target.get(key) ?? "";
        const want = placeholders(english);
        const got = placeholders(text);
        // A singular form may spell the number out ("una página").
        if (key.endsWith("_one")) {
          expect(got.filter((p) => p !== "count"), key).toEqual(want.filter((p) => p !== "count"));
        } else {
          expect(got, key).toEqual(want);
        }
      }
    });

    it(`${code} has no empty translations`, () => {
      for (const [key, text] of target) expect(text.trim(), key).not.toBe("");
    });
  }
});
