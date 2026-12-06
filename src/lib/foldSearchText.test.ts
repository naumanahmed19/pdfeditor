import { describe, expect, it } from "vitest";
import { foldSearchText } from "./utils";
import { matchesToolSearch } from "../components/tools/toolRegistry";

describe("foldSearchText", () => {
  it("ignores case and accents", () => {
    expect(foldSearchText("Configuración")).toBe("configuracion");
    expect(foldSearchText("Écraser   la PAGE")).toBe("ecraser la page");
  });

  it("keeps letters from non-Latin scripts", () => {
    expect(foldSearchText("Настройки")).toBe("настройки");
    expect(foldSearchText("设置 · 工具")).toBe("设置 工具");
    expect(foldSearchText("ページを回転")).toBe("ページを回転");
    expect(foldSearchText("Настройка й")).toBe("настройка й");
  });
});

describe("matchesToolSearch", () => {
  it("matches without accents and in other scripts", () => {
    expect(matchesToolSearch("configuracion", ["Configuración"])).toBe(true);
    expect(matchesToolSearch("回転", ["ページを回転"])).toBe(true);
    expect(matchesToolSearch("сжат", ["Сжатие"])).toBe(true);
    expect(matchesToolSearch("merge", ["Combinar PDF"])).toBe(false);
  });
});
