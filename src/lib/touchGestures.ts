type Point = { x: number; y: number };

interface TextDrag {
  start(layer: HTMLElement, point: Point): void;
  move(point: Point): void;
  end(point: Point): void;
  cancel(): void;
}

/** Own single-finger markup only. Native scroll and long-press remain available
 * in Read. Drawing layers own their first pointer until a second finger joins. */
export function attachTouchGestures(root: HTMLElement, text?: TextDrag) {
  const fingers = new Map<number, Point>();
  let panning = false;
  let selecting = false;
  let center: Point | null = null;

  function midpoint() {
    const [a, b] = fingers.values();
    return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
  }

  function cancel() {
    if (selecting) text?.cancel();
    selecting = false;
    panning = false;
    center = null;
    fingers.clear();
  }

  function pointer(e: PointerEvent) {
    if (e.pointerType !== "touch") return;
    const point = { x: e.clientX, y: e.clientY };
    if (e.type === "pointerdown") {
      const target = e.target as Element;
      if (!fingers.size && !text && !target.closest("[data-touch-draw]")) return;
      fingers.set(e.pointerId, point);
      if (fingers.size === 1) {
        const layer = target.closest<HTMLElement>(".textLayer");
        if (!text || !layer) return;
        selecting = true;
        e.preventDefault();
        root.setPointerCapture(e.pointerId);
        text.start(layer, point);
        return;
      }
      if (!panning) {
        if (selecting) text?.cancel();
        selecting = false;
        panning = true;
        // Transfer capture from drawing layers, which discard their draft on loss.
        for (const id of fingers.keys()) root.setPointerCapture(id);
        center = midpoint();
      }
    } else if (!fingers.has(e.pointerId)) return;

    if (panning) {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
    }
    if (e.type === "pointermove") {
      fingers.set(e.pointerId, point);
      if (panning) {
        const next = midpoint();
        if (center && next) {
          root.scrollLeft += center.x - next.x;
          root.scrollTop += center.y - next.y;
        }
        center = next;
      } else if (selecting) text?.move(point);
    } else if (e.type === "pointerup" || e.type === "pointercancel") {
      if (selecting) {
        if (e.type === "pointerup") text?.end(point);
        else text?.cancel();
        selecting = false;
      }
      fingers.delete(e.pointerId);
      center = midpoint();
      // A remaining finger must not resume a canceled stroke.
      if (!fingers.size) panning = false;
    }
  }

  const events = ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const;
  for (const name of events) root.addEventListener(name, pointer, true);
  window.addEventListener("blur", cancel);
  return () => {
    cancel();
    for (const name of events) root.removeEventListener(name, pointer, true);
    window.removeEventListener("blur", cancel);
  };
}
