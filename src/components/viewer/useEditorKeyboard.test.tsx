// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useEditorKeyboard } from "./useEditorKeyboard";

function Viewer() {
  const ref = useRef<HTMLDivElement>(null);
  const open = useEditorKeyboard(ref);
  return <div ref={ref} data-open={open}><textarea /></div>;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("keeps the editor shell visible and reverses only keyboard-induced scrolling", () => {
  vi.useFakeTimers();
  const viewport = Object.assign(new EventTarget(), {
    height: innerHeight, offsetTop: 0, scale: 1,
  });
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  const { getByRole, unmount } = render(<Viewer />, { container: root });
  const field = getByRole("textbox");
  const viewer = field.parentElement!;
  viewer.getBoundingClientRect = () => new DOMRect(0, 100, 400, 280);
  field.getBoundingClientRect = () => new DOMRect(0, 440, 150, 20);
  field.focus();
  function resize(height: number, offsetTop: number) {
    act(() => {
      Object.assign(viewport, { height, offsetTop });
      viewport.dispatchEvent(new Event("resize"));
      vi.advanceTimersByTime(20);
    });
  }
  viewer.scrollTop = 90;
  resize(380, 210);
  expect(root.style.getPropertyValue("--keyboard-top")).toBe("210px");
  expect(viewer.scrollTop).toBe(186);
  resize(innerHeight, 0);
  expect(viewer.scrollTop).toBe(90);
  expect(root.hasAttribute("data-editor-keyboard")).toBe(false);
  resize(380, 0);
  viewer.scrollTop = 330;
  resize(innerHeight, 0);
  expect(viewer.scrollTop).toBe(330);
  unmount();
  root.remove();
});
