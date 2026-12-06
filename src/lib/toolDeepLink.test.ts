import { describe, expect, it } from "vitest";
import { resolveToolParam, searchForScreen, toolFromSearch } from "./toolDeepLink";

describe("resolveToolParam", () => {
  it("accepts tool screen ids", () => {
    expect(resolveToolParam("compress")).toBe("compress");
    expect(resolveToolParam("pagenumbers")).toBe("pagenumbers");
    expect(resolveToolParam(" Merge ")).toBe("merge");
  });

  it("maps landing-page slugs to their tool", () => {
    expect(resolveToolParam("compress-pdf")).toBe("compress");
    expect(resolveToolParam("pdf-to-jpg")).toBe("export");
    expect(resolveToolParam("jpg-to-pdf")).toBe("createimages");
    expect(resolveToolParam("word-to-pdf")).toBe("createdoc");
    expect(resolveToolParam("add-page-numbers-to-pdf")).toBe("pagenumbers");
  });

  it("ignores screens that are not tools, and unknown values", () => {
    expect(resolveToolParam("viewer")).toBeNull();
    expect(resolveToolParam("settings")).toBeNull();
    expect(resolveToolParam("welcome")).toBeNull();
    expect(resolveToolParam("constructor")).toBeNull();
    expect(resolveToolParam("")).toBeNull();
    expect(resolveToolParam(null)).toBeNull();
  });
});

describe("toolFromSearch", () => {
  it("reads the tool parameter from a query string", () => {
    expect(toolFromSearch("?tool=split")).toBe("split");
    expect(toolFromSearch("?utm_source=site&tool=rotate-pdf")).toBe("rotate");
    expect(toolFromSearch("")).toBeNull();
  });
});

describe("searchForScreen", () => {
  it("sets the tool parameter on a tool screen", () => {
    expect(searchForScreen("", "compress")).toBe("?tool=compress");
    expect(searchForScreen("?tool=compress-pdf", "compress")).toBe("?tool=compress");
  });

  it("removes it elsewhere and keeps other parameters", () => {
    expect(searchForScreen("?tool=merge", "viewer")).toBe("");
    expect(searchForScreen("?ref=x&tool=merge", "welcome")).toBe("?ref=x");
    expect(searchForScreen("?ref=x", "split")).toBe("?ref=x&tool=split");
  });
});
