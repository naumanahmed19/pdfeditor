import { describe, expect, it } from "vitest";
import { resolveLanguage, resolveSystemLanguage, type UiLanguage } from "./languages";
import en from "./locales/en.json";
import es from "./locales/es.json";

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
    expect(resolveSystemLanguage(["ja-JP", "es-ES", "en"])).toBe("es");
  });

  it("falls back to English for unsupported or empty lists", () => {
    expect(resolveSystemLanguage(["ja-JP", "zh-CN"])).toBe("en");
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
  [...s.matchAll(/\{\{\s*(\w+)[^}]*\}\}|<(\w+)>/g)].map((m) => m[1] ?? m[2]).sort();

describe("locale files", () => {
  const source = flatten(en as Tree);
  const locales: Record<string, Tree> = { es: es as Tree };

  for (const [code, tree] of Object.entries(locales)) {
    const target = flatten(tree);

    it(`${code} has exactly the English keys`, () => {
      expect([...target.keys()].sort()).toEqual([...source.keys()].sort());
    });

    it(`${code} keeps every placeholder and tag`, () => {
      for (const [key, text] of source) {
        expect(placeholders(target.get(key) ?? ""), key).toEqual(placeholders(text));
      }
    });
  }
});
