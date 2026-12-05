import { describe, expect, it } from "vitest";
import { resolveProSource } from "./pro";

describe("resolveProSource", () => {
  it("unlocks Pro in the paid store builds", () => {
    expect(resolveProSource({ channel: "mac-app-store", dev: false }, false)).toBe("store");
    expect(resolveProSource({ channel: "microsoft-store", dev: false }, false)).toBe("store");
  });

  it("keeps the web, extension and direct-download builds on the free tier", () => {
    expect(resolveProSource({ channel: undefined, dev: false }, false)).toBeNull();
    expect(resolveProSource({ channel: "snap", dev: false }, false)).toBeNull();
  });

  it("ignores the preview switch in a production build", () => {
    expect(resolveProSource({ channel: undefined, dev: false }, true)).toBeNull();
  });

  it("honours the preview switch in development only", () => {
    expect(resolveProSource({ channel: undefined, dev: true }, true)).toBe("dev-preview");
    expect(resolveProSource({ channel: undefined, dev: true }, false)).toBeNull();
  });
});
