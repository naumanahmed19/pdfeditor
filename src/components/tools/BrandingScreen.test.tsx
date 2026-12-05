// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRAND_KIT_STORAGE_KEY, resetBrandKitCache } from "../../lib/brandKit";
import { BrandLogo } from "../layout/BrandLogo";
import { BrandingScreen } from "./BrandingScreen";

const pro = vi.hoisted(() => ({ source: null as "store" | "dev-preview" | null }));
const app = vi.hoisted(() => ({
  pdf: {} as unknown,
  numPages: 2,
  docVersion: 1,
  docName: "report.pdf",
  docBytes: new Uint8Array([1, 2, 3]),
  applyBytesOp: vi.fn(async () => undefined),
  openBytes: vi.fn(async () => "id"),
  downloadCurrent: vi.fn(),
}));

vi.mock("../../store", () => ({ useApp: () => app }));
vi.mock("../../lib/pro", () => ({
  canPreviewPro: false,
  setDevProPreview: vi.fn(),
  useProSource: () => pro.source,
}));
// The preview renders through the PDFium engine, which is not loaded in unit tests.
vi.mock("./branding/parts", async (original) => ({
  ...(await original<typeof import("./branding/parts")>()),
  LivePreview: ({ testId }: { testId: string }) => <div data-testid={testId} />,
}));

const firmName = () => screen.getByPlaceholderText("Hartley & Rowe LLP") as HTMLInputElement;
const openTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const panel = () => within(screen.getByRole("tabpanel"));

beforeEach(() => {
  localStorage.clear();
  resetBrandKitCache();
  app.applyBytesOp.mockClear();
  app.openBytes.mockClear();
  pro.source = null;
});
afterEach(cleanup);

describe("BrandingScreen", () => {
  it("offers every branding tool", () => {
    render(<BrandingScreen />);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Brand kit",
      "Letterhead",
      "Cover page",
      "Stamps",
      "Signature block",
      "Templates",
      "Properties",
    ]);
  });

  it("lets a free user set up the kit and preview, but locks every apply action", () => {
    render(<BrandingScreen />);
    fireEvent.change(firmName(), { target: { value: "Acme Legal" } });
    expect(screen.getByTestId("pro-lock")).toBeTruthy();
    expect(screen.getByTestId("brand-kit-preview")).toBeTruthy();

    for (const tab of ["Letterhead", "Cover page", "Stamps", "Signature block", "Templates", "Properties"]) {
      openTab(tab);
      const locked = panel().getByTestId("branding-apply-locked") as HTMLButtonElement;
      expect(locked.disabled).toBe(true);
    }
    expect(app.applyBytesOp).not.toHaveBeenCalled();
    expect(app.openBytes).not.toHaveBeenCalled();
  });

  it("applies the letterhead when Pro is unlocked", async () => {
    pro.source = "store";
    render(<BrandingScreen />);
    fireEvent.change(firmName(), { target: { value: "Acme Legal" } });
    openTab("Letterhead");
    fireEvent.click(panel().getByRole("button", { name: "Apply letterhead" }));

    expect(screen.queryByTestId("pro-lock")).toBeNull();
    await waitFor(() =>
      expect(app.applyBytesOp).toHaveBeenCalledWith(expect.any(Function), "Letterhead added"),
    );
  });

  it("explains a fixable problem instead of touching the document", async () => {
    pro.source = "store";
    render(<BrandingScreen />);
    // No firm name, logo or contact line yet.
    openTab("Letterhead");
    fireEvent.click(panel().getByRole("button", { name: "Apply letterhead" }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(app.applyBytesOp).not.toHaveBeenCalled();
  });

  it("creates a new document from a template", async () => {
    pro.source = "store";
    render(<BrandingScreen />);
    fireEvent.change(firmName(), { target: { value: "Acme Legal" } });
    openTab("Templates");
    fireEvent.click(panel().getByRole("radio", { name: "Fillable form" }));
    fireEvent.click(panel().getByRole("button", { name: "Create document" }));
    await waitFor(() =>
      expect(app.openBytes).toHaveBeenCalledWith(expect.any(Uint8Array), "Client intake form.pdf"),
    );
  });

  it("shows the invoice total as lines are entered", () => {
    render(<BrandingScreen />);
    openTab("Templates");
    fireEvent.click(panel().getByRole("radio", { name: "Invoice" }));
    fireEvent.change(panel().getByLabelText("Line 1 description"), { target: { value: "Advice" } });
    fireEvent.change(panel().getByLabelText("Line 1 quantity"), { target: { value: "2" } });
    fireEvent.change(panel().getByLabelText("Line 1 rate"), { target: { value: "150" } });
    expect(panel().getByTestId("invoice-total").textContent).toContain("$300.00");
  });

  it("saves registration details and offers the firm's own letterhead as a layout", () => {
    render(<BrandingScreen />);
    fireEvent.click(panel().getByRole("button", { name: "Add detail" }));
    fireEvent.change(panel().getByLabelText("Detail 1 label"), { target: { value: "VAT no." } });
    fireEvent.change(panel().getByLabelText("Detail 1 value"), { target: { value: "GB 123" } });
    expect(JSON.parse(localStorage.getItem(BRAND_KIT_STORAGE_KEY)!).details).toEqual([
      { label: "VAT no.", value: "GB 123" },
    ]);
    expect(panel().getByRole("button", { name: "Upload letterhead" })).toBeTruthy();

    openTab("Letterhead");
    expect(panel().getByRole("radio", { name: "Your own" })).toBeTruthy();
  });

  it("remembers the brand kit on this device", () => {
    render(<BrandingScreen />);
    fireEvent.change(firmName(), { target: { value: "Acme Legal" } });
    cleanup();
    expect(JSON.parse(localStorage.getItem(BRAND_KIT_STORAGE_KEY)!).firmName).toBe("Acme Legal");

    resetBrandKitCache();
    render(<BrandingScreen />);
    expect(firmName().value).toBe("Acme Legal");
  });
});

describe("white label", () => {
  const saveKit = (whiteLabel: boolean) =>
    localStorage.setItem(BRAND_KIT_STORAGE_KEY, JSON.stringify({ firmName: "Acme Legal", whiteLabel }));

  it("shows the firm's name in place of the PickPDF wordmark for Pro users who opt in", () => {
    pro.source = "store";
    saveKit(true);
    render(<BrandLogo />);
    expect(screen.getByTestId("white-label-name").textContent).toBe("Acme Legal");
    expect(screen.queryByText("PDF")).toBeNull();
  });

  it("keeps the PickPDF wordmark when the option is off or the build is free", () => {
    pro.source = "store";
    saveKit(false);
    render(<BrandLogo />);
    expect(screen.queryByTestId("white-label-name")).toBeNull();
    cleanup();

    pro.source = null;
    resetBrandKitCache();
    saveKit(true);
    render(<BrandLogo />);
    expect(screen.queryByTestId("white-label-name")).toBeNull();
    expect(screen.getByText("PDF")).toBeTruthy();
  });
});
