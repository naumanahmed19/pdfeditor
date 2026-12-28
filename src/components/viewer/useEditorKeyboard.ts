import { useLayoutEffect, useState, type RefObject } from "react";

/** Android can pan the entire WebView for the IME without resizing innerHeight.
 * Fit the shell to the visible viewport and scroll only the PDF to reveal the edit. */
export function useEditorKeyboard(viewer: RefObject<HTMLElement>) {
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const root = document.getElementById("root");
    if (!viewport || !root || !navigator.maxTouchPoints) return;
    let active = false;
    let frame = 0;
    let before = 0;
    let adjusted = 0;

    function reset() {
      if (!active) return;
      active = false;
      root!.removeAttribute("data-editor-keyboard");
      root!.style.removeProperty("--keyboard-top");
      root!.style.removeProperty("--keyboard-height");
      const el = viewer.current;
      if (el && Math.abs(el.scrollTop - adjusted) < 1) el.scrollTop = before;
    }
    const update = () => {
      const el = viewer.current;
      const field = document.activeElement;
      const editing = el && field instanceof HTMLElement && el.contains(field) &&
        field.matches("textarea, [contenteditable=true]");
      const keyboard = viewport.scale === 1 && window.innerHeight - viewport.height > 100;
      if (!keyboard || !el || (!active && !editing)) {
        reset();
        setOpen(false);
        return;
      }
      if (!active) {
        before = adjusted = el.scrollTop;
        active = true;
        setOpen(true);
      }
      root.setAttribute("data-editor-keyboard", "");
      root.style.setProperty("--keyboard-top", viewport.offsetTop + "px");
      root.style.setProperty("--keyboard-height", viewport.height + "px");
      if (!editing) return;
      const bounds = el.getBoundingClientRect();
      let box = field.getBoundingClientRect();
      const selection = window.getSelection();
      if (field.isContentEditable && selection?.rangeCount && field.contains(selection.focusNode)) {
        const caret = selection.getRangeAt(0).getBoundingClientRect();
        if (caret.height) box = caret;
      }
      // Leave space for the formatting row and the Done/Cancel controls.
      const top = bounds.top + Math.min(92, bounds.height / 2);
      const shift = box.top < top ? box.top - top : Math.max(0, box.bottom + 16 - bounds.bottom);
      if (Math.abs(el.scrollTop - adjusted) > 1) before = el.scrollTop;
      el.scrollTop += shift;
      adjusted = el.scrollTop;
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    document.addEventListener("focusin", sync);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      document.removeEventListener("focusin", sync);
      reset();
    };
  }, [viewer]);
  return open;
}
