import { useTranslation } from '../../i18n';
import { useEffect, useState, type RefObject } from "react";
import { Highlighter, Underline } from "lucide-react";

/** Leave room for Android's selection handles and native copy menu. */
export function SelectionActions({ viewer }: { viewer: RefObject<HTMLElement> }) {
  const { t } = useTranslation();
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    const el = viewer.current;
    if (!el || !navigator.maxTouchPoints) return;
    const update = () => {
      const sel = window.getSelection();
      if (!sel?.rangeCount || sel.isCollapsed || !el.contains(sel.anchorNode) ||
          !el.contains(sel.focusNode) || !sel.anchorNode?.parentElement?.closest(".textLayer")) {
        setPosition(null);
        return;
      }
      const box = sel.getRangeAt(0).getBoundingClientRect();
      const bounds = el.getBoundingClientRect();
      if (box.bottom < bounds.top || box.top > bounds.bottom) {
        setPosition(null);
        return;
      }
      const below = box.bottom + 38;
      setPosition({
        left: Math.max(bounds.left + 8, Math.min(box.left, bounds.right - 236)),
        top: below + 52 < bounds.bottom ? below : Math.max(bounds.top + 6, box.top - 108),
      });
    };
    update();
    document.addEventListener("selectionchange", update);
    el.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("selectionchange", update);
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [viewer]);
  if (!position) return null;
  return (
    <div
      className="fixed z-50 flex rounded-xl border bg-background p-1 shadow-lg"
      style={position}
      onPointerDown={(e) => e.preventDefault()}
    >
      {(["highlight", "underline"] as const).map((style) => {
        const Icon = style === "highlight" ? Highlighter : Underline;
        return (
          <button key={style} type="button"
            className="flex h-11 items-center gap-2 rounded-lg px-3 text-xs font-medium active:bg-muted"
            onClick={() => window.dispatchEvent(
              new CustomEvent("pdfwb:highlight-selection", { detail: { style } }),
            )}
          >
            <Icon className="h-4 w-4 text-primary" />
            {t('toolbar.tools.' + style + '.name')}
          </button>
        );
      })}
    </div>
  );
}
