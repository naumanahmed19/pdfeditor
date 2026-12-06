// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Screen } from "../../types";
import { CompressScreen } from "./ToolsScreens";
import { useToolDeepLink } from "./useToolDeepLink";

const app = vi.hoisted(() => ({
  pdf: null as unknown,
  docBytes: null as Uint8Array | null,
  numPages: 0,
  docVersion: 1,
  screen: "compress",
  openFile: vi.fn(async () => true),
  setScreen: vi.fn(),
}));

vi.mock("../../store", () => ({ useApp: () => app }));
vi.mock("../layout/Sidebar", () => ({ Thumbnail: () => null }));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("empty tool screen", () => {
  it("opens a chosen PDF and stays on the tool", async () => {
    render(<CompressScreen />);
    expect(screen.getByRole("button", { name: "Choose a PDF" })).toBeTruthy();

    const file = new File([new Uint8Array([37, 80, 68, 70])], "scan.pdf", {
      type: "application/pdf",
    });
    const input = screen.getByTestId("tool-choose-pdf-input");
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });

    expect(app.openFile).toHaveBeenCalledWith(file, undefined);
    expect(app.setScreen).toHaveBeenLastCalledWith("compress");
  });
});

describe("useToolDeepLink", () => {
  const mount = (initial: { screen: Screen; restoring: boolean }) => {
    const setScreen = vi.fn();
    const hook = renderHook(
      ({ screen, restoring }) => useToolDeepLink(screen, setScreen, restoring),
      { initialProps: initial },
    );
    return { setScreen, ...hook };
  };

  it("opens the tool from ?tool= and re-applies it after session restore", () => {
    window.history.replaceState(null, "", "/?tool=pdf-to-jpg");
    const { setScreen, rerender } = mount({ screen: "viewer", restoring: true });
    expect(setScreen).toHaveBeenCalledWith("export");

    // Restore reopened the last document, which switched to the viewer.
    setScreen.mockClear();
    rerender({ screen: "viewer", restoring: false });
    expect(setScreen).toHaveBeenCalledWith("export");
    // The URL is left alone until the tool is actually showing.
    expect(window.location.search).toBe("?tool=pdf-to-jpg");

    rerender({ screen: "export", restoring: false });
    expect(window.location.search).toBe("?tool=export");
  });

  it("keeps the URL in step with later navigation", () => {
    window.history.replaceState(null, "", "/?ref=site");
    const { setScreen, rerender } = mount({ screen: "viewer", restoring: false });
    expect(setScreen).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?ref=site");

    rerender({ screen: "merge", restoring: false });
    expect(window.location.search).toBe("?ref=site&tool=merge");

    rerender({ screen: "viewer", restoring: false });
    expect(window.location.search).toBe("?ref=site");
  });
});
