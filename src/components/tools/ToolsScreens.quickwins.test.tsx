// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageNumbersScreen, RotateScreen, UnlockScreen } from "./ToolsScreens";

const rotatePages = vi.hoisted(() => vi.fn(async (bytes: Uint8Array) => bytes));
const addPageNumbers = vi.hoisted(() => vi.fn(async (bytes: Uint8Array) => bytes));
const allAllowed = {
  print: true,
  copy: true,
  modify: true,
  annotate: true,
  fillForms: true,
  restricted: false,
};
const app = vi.hoisted(() => ({
  pdf: { page: vi.fn(() => ({ width: 400, height: 600 })) } as unknown,
  numPages: 3,
  docVersion: 1,
  docBytes: new Uint8Array([1, 2, 3]),
  screen: "rotate",
  activeProtected: false,
  activeWrapped: false,
  docPermissions: {} as Record<string, boolean>,
  applyBytesOp: vi.fn(),
  downloadCurrent: vi.fn(),
  openFile: vi.fn(),
  removePassword: vi.fn(async () => undefined),
  setScreen: vi.fn(),
  setSecurityModalOpen: vi.fn(),
  unlockPermissions: vi.fn(async () => true),
}));

vi.mock("../../store", () => ({ useApp: () => app }));
vi.mock("../../lib/pdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/pdf")>()),
  renderPageToCanvas: vi.fn(async () => undefined),
}));
vi.mock("../../lib/pdftools", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/pdftools")>()),
  addPageNumbers,
  rotatePages,
}));
vi.mock("../layout/Sidebar", () => ({ Thumbnail: () => null }));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

/** Run the bytes callback the screen handed to applyBytesOp. */
const runLastOp = async () => {
  const [op] = app.applyBytesOp.mock.calls.at(-1)!;
  await op(app.docBytes);
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  app.activeProtected = false;
  app.docPermissions = { ...allAllowed };
});

describe("Rotate pages tool", () => {
  it("rotates the whole document until pages are picked, then only those", async () => {
    app.docPermissions = { ...allAllowed };
    render(<RotateScreen />);

    expect(screen.getByTestId("rotate-scope").textContent).toBe("Applies to all 3 pages");
    fireEvent.click(screen.getByRole("button", { name: "Rotate right" }));
    await runLastOp();
    expect(rotatePages).toHaveBeenLastCalledWith(app.docBytes, [0, 1, 2], 90);

    fireEvent.click(screen.getByRole("button", { name: "Page 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Page 3" }));
    expect(screen.getByTestId("rotate-scope").textContent).toBe("Applies to 2 selected pages");
    fireEvent.click(screen.getByRole("button", { name: "Rotate left" }));
    await runLastOp();
    expect(rotatePages).toHaveBeenLastCalledWith(app.docBytes, [0, 2], -90);
  });
});

describe("Page numbers tool", () => {
  it("previews the numbering and applies the chosen position", async () => {
    app.docPermissions = { ...allAllowed };
    render(<PageNumbersScreen />);

    expect(screen.getByTestId("page-number-preview-text").textContent).toBe("1 / 3");
    fireEvent.click(screen.getByRole("button", { name: "Add page numbers" }));
    await runLastOp();
    expect(addPageNumbers).toHaveBeenCalledWith(app.docBytes, {
      fontSize: 10,
      position: "bottom-center",
    });
  });
});

describe("Unlock PDF tool", () => {
  it("offers to protect a document that has no protection", () => {
    app.docPermissions = { ...allAllowed };
    render(<UnlockScreen />);

    expect(screen.getByText("This document has no password or restrictions.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove protection" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Protect this PDF…" }));
    expect(app.setSecurityModalOpen).toHaveBeenCalledWith(true);
  });

  it("lists restrictions and removes protection from a locked document", async () => {
    app.activeProtected = true;
    app.docPermissions = { ...allAllowed, print: false, restricted: true };
    render(<UnlockScreen />);

    expect(screen.getByText("Printing").parentElement?.textContent).toContain("(not allowed)");
    fireEvent.change(screen.getByPlaceholderText("Permissions password"), {
      target: { value: "test-owner" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    expect(app.unlockPermissions).toHaveBeenCalledWith("test-owner");

    fireEvent.click(screen.getByRole("button", { name: "Remove protection" }));
    expect(app.removePassword).toHaveBeenCalledTimes(1);
  });
});
