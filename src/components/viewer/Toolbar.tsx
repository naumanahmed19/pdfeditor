import {
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import {
  Bold,
  Check,
  ChevronDown,
  Circle,
  Copy,
  Eraser,
  FormInput,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  Lock,
  LockOpen,
  MessageSquare,
  MessageSquareQuote,
  Minus,
  MoveUpRight,
  PaintBucket,
  Pencil,
  Pentagon,
  PencilRuler,
  Redo2,
  RotateCw,
  Ruler,
  Spline,
  SquareSlash,
  Square,
  TextCursorInput,
  Trash2,
  Type,
  Underline,
  Undo2,
  X,
} from "lucide-react";
import { useApp, type EditTextScope } from "../../store";
import { Button } from "../ui/button";
import { ColorSwatch } from "../ui/color-swatch";
import {
  BlockFormatControls,
  ColorPresets,
  FillControl,
  FONT_OPTIONS,
  FONT_SIZES,
  HIGHLIGHT_PRESETS,
  INK_PRESETS,
  SizePresets,
  StrokeWidthSelect,
  StyleToggle,
  TextStyleControls,
} from "./StyleControls";
import { activeTextEditor } from "../../lib/activeTextEditor";
import { activeBlockEditor } from "../../lib/activeBlockEditor";
import { activeInlineEdit } from "../../lib/activeInlineEdit";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { LinkProperties } from "./LinkProperties";
import { hasLinkTarget } from "../../lib/linktarget";
import { Separator } from "../ui/separator";
import { Tip, TooltipProvider } from "../ui/tooltip";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";
import { cn, ROTATABLE_KINDS } from "../../lib/utils";
import { useTranslation } from "../../i18n";
import { formatScale } from "../../lib/measure";
import {
  BASIC_EDITOR_TOOLS,
  EDITOR_TOOLS,
  findEditorTool,
  selectEditorTool,
} from "./editorToolRegistry";
import type { EditorToolDefinition } from "./editorToolRegistry";
import type {
  Annotation,
  FontFamilyKind,
  FormFieldAnnotation,
  MarkAnnotation,
  MarkSymbol,
  ShapeAnnotation,
  TextAnnotation,
  ToolKind,
} from "../../types";

/**
 * Horizontally scrollable row: instead of wrapping onto a second line when it
 * overflows (narrow screens), the content stays on one line and can be
 * scrolled by wheel, touch, or click-and-drag ("slide"). A drag past a small
 * threshold scrolls and swallows the trailing click so buttons aren't
 * accidentally toggled mid-slide.
 */
function DragScroll({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const st = useRef({ down: false, moved: false, startX: 0, startLeft: 0 });

  return (
    <div
      ref={ref}
      // scrollbar-none: no visible bar, but wheel/touch/drag still scroll.
      // [&>*]:shrink-0 keeps every item at its natural width so the row
      // overflows (and scrolls) instead of squishing controls.
      className={cn(
        "flex min-w-0 items-center gap-1 overflow-x-auto [&>*]:shrink-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
      onWheel={(e) => {
        const el = ref.current;
        if (el && el.scrollWidth > el.clientWidth && e.deltaY !== 0) {
          el.scrollLeft += e.deltaY;
        }
      }}
      onPointerDown={(e) => {
        const el = ref.current;
        if (!el || e.button !== 0) return;
        st.current = { down: true, moved: false, startX: e.clientX, startLeft: el.scrollLeft };
      }}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el || !st.current.down) return;
        // Self-heal if the button was released off-element (no pointerup fired):
        // a plain hover carries no buttons, so it must never scroll.
        if (e.buttons === 0) {
          st.current.down = false;
          return;
        }
        const dx = e.clientX - st.current.startX;
        if (!st.current.moved && Math.abs(dx) > 5) {
          st.current.moved = true;
          el.setPointerCapture?.(e.pointerId);
          el.style.cursor = "grabbing";
        }
        if (st.current.moved) el.scrollLeft = st.current.startLeft - dx;
      }}
      onPointerUp={(e) => {
        const el = ref.current;
        if (el && st.current.moved) {
          el.releasePointerCapture?.(e.pointerId);
          el.style.cursor = "";
          // Cancel the click that would otherwise toggle a button under the pointer.
          const block = (ev: Event) => {
            ev.stopPropagation();
            ev.preventDefault();
          };
          el.addEventListener("click", block, { capture: true, once: true });
          setTimeout(
            () => el.removeEventListener("click", block, { capture: true } as EventListenerOptions),
            0,
          );
        }
        st.current.down = false;
      }}
      onPointerCancel={() => {
        st.current.down = false;
        st.current.moved = false;
        if (ref.current) ref.current.style.cursor = "";
      }}
    >
      {children}
    </div>
  );
}

/**
 * Native <select> dressed exactly like the shadcn Select trigger (ui/select).
 * The inline text editor needs NATIVE semantics: the shared Select renders its
 * listbox in a portal, which moves focus out of [data-inline-edit-controls]
 * and would commit the in-place edit prematurely.
 */
function NativeSelect({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { className?: string }) {
  return (
    <span className={cn("relative inline-flex", className)}>
      <select
        {...props}
        className="h-8 w-full appearance-none truncate rounded-md border border-input bg-background pl-2 pr-7 text-xs text-foreground outline-none transition focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      />
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    </span>
  );
}

/** Contextual control for turning a selected text box into a clickable link —
 *  a toggle button opening the shared "Link properties" picker. */
function TextLinkControl({
  ann,
  onPatch,
}: {
  ann: TextAnnotation;
  onPatch: (p: Partial<TextAnnotation>) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const linked = hasLinkTarget(ann.link);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tip label={t("toolbar.link")} desc={t("toolbar.linkDescription")}>
        <PopoverTrigger
          className={cn(
            "flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors",
            linked
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <Link2 className="h-4 w-4" />
          {linked ? t("toolbar.linked") : t("toolbar.link")}
        </PopoverTrigger>
      </Tip>
      <PopoverContent
        data-ann-controls
        side="bottom"
        align="start"
        sideOffset={8}
        className="w-72 p-3"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <LinkProperties
          target={ann.link ?? { targetType: "url", value: "" }}
          onChange={(t) => onPatch({ link: t })}
          onDelete={
            linked
              ? () => {
                  onPatch({ link: undefined });
                  setOpen(false);
                }
              : undefined
          }
          deleteLabel={t("toolbar.removeLink")}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

export function EditorToolbar() {
  const app = useApp();
  const { t } = useTranslation();
  // Tool names/descriptions live in the registry in English; translate at render.
  const toolName = (tool: EditorToolDefinition) =>
    t(`toolbar.tools.${tool.key}.name`, { defaultValue: tool.name });
  const toolDesc = (tool: EditorToolDefinition) =>
    t(`toolbar.tools.${tool.key}.description`, { defaultValue: tool.description });

  // Leaving the distance tool aborts a pending calibration — otherwise the
  // NEXT distance drawn (much later) would silently become the reference line.
  useEffect(() => {
    if (app.measureCalibrating && app.tool !== "measuredist") {
      app.setMeasureCalibrating(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.tool, app.measureCalibrating]);

  // Live handle to an in-place "edit existing text" session, so its font /
  // size / color controls render in this toolbar's contextual row.
  useSyncExternalStore(activeInlineEdit.subscribe, activeInlineEdit.getVersion);
  const inlineEdit = activeInlineEdit.current;

  // Re-render as the caret/selection moves inside a rich-text box, so the
  // B/I/U/S/font/size/color controls track the selection's style. Only active
  // while a text box is being edited (activeTextEditor is set).
  const [, bumpSel] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const onSel = () => {
      if (activeTextEditor.current) bumpSel();
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, []);

  // Single-key tool shortcuts (V/M/T/E/G/H/C/D/R/O/L/W/X) — ignored while
  // typing anywhere (inputs, selects, the rich text editor).
  const toolActionsRef = useRef({
    setPendingStamp: app.setPendingStamp,
    setSelected: app.setSelected,
    setTool: app.setTool,
  });
  toolActionsRef.current = {
    setPendingStamp: app.setPendingStamp,
    setSelected: app.setSelected,
    setTool: app.setTool,
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      if (activeTextEditor.current) return;
      const tool = EDITOR_TOOLS.find(
        (x) => x.shortcut?.toLowerCase() === e.key.toLowerCase(),
      );
      if (tool) {
        e.preventDefault();
        selectEditorTool(toolActionsRef.current, tool.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!app.pdf) return null;

  // The visible basics stay a single-select toggle group. Creation/edit tools
  // live in flyouts below, but still route through the same selection logic.
  const basicToolValue =
    !app.pendingStamp && BASIC_EDITOR_TOOLS.some((tool) => tool.key === app.tool)
      ? [app.tool]
      : [];

  const selectTool = (key: ToolKind) => {
    selectEditorTool(app, key);
  };

  const handleToolChange = (values: string[]) => {
    const key = values[0] as ToolKind | undefined;
    if (!key) return; // ignore toggling the active tool off
    selectTool(key);
  };

  // When a text box is selected, style controls edit it directly.
  const selectedText = (() => {
    if (!app.selected) return null;
    const ann = (app.annotations[app.selected.page] ?? []).find(
      (a) => a.id === app.selected!.id,
    );
    return ann && ann.kind === "text" ? ann : null;
  })();
  const activeBoxDraft =
    selectedText && activeBlockEditor.current?.annId === selectedText.id
      ? activeBlockEditor.current
      : null;

  const patchSelectedText = (patch: Partial<TextAnnotation>) => {
    if (selectedText && app.selected && !selectedText.locked) {
      if (activeBoxDraft) {
        activeBoxDraft.patchBox(patch);
        bumpSel();
        return;
      }
      app.updateAnnotation(app.selected.page, {
        ...selectedText,
        ...patch,
      } as TextAnnotation);
    }
  };

  const selectedFormField = (() => {
    if (!app.selected) return null;
    const ann = (app.annotations[app.selected.page] ?? []).find(
      (a) => a.id === app.selected!.id,
    );
    return ann && ann.kind === "formfield" ? ann : null;
  })();

  const patchSelectedFormField = (patch: Partial<FormFieldAnnotation>) => {
    if (selectedFormField && app.selected && !selectedFormField.locked) {
      app.updateAnnotation(app.selected.page, {
        ...selectedFormField,
        ...patch,
      } as FormFieldAnnotation);
    }
  };

  // Any selected annotation (for the selection chip + duplicate/delete).
  const selectedAnn = app.selected
    ? ((app.annotations[app.selected.page] ?? []).find((a) => a.id === app.selected!.id) ?? null)
    : null;

  const KIND_CHIP: Partial<Record<string, { icon: typeof Type; label: string }>> = {
    text: { icon: Type, label: t("toolbar.kinds.text") },
    rect: { icon: Square, label: t("toolbar.kinds.rect") },
    ellipse: { icon: Circle, label: t("toolbar.kinds.ellipse") },
    line: { icon: Minus, label: t("toolbar.kinds.line") },
    arrow: { icon: MoveUpRight, label: t("toolbar.kinds.arrow") },
    polygon: { icon: Pentagon, label: t("toolbar.kinds.polygon") },
    polyline: { icon: Spline, label: t("toolbar.kinds.polyline") },
    measure: { icon: Ruler, label: t("toolbar.kinds.measure") },
    ink: { icon: Pencil, label: t("toolbar.kinds.ink") },
    mark: { icon: Check, label: t("toolbar.kinds.mark") },
    link: { icon: Link2, label: t("toolbar.kinds.link") },
    highlight: { icon: Highlighter, label: t("toolbar.kinds.highlight") },
    markup: { icon: Underline, label: t("toolbar.kinds.markup") },
    note: { icon: MessageSquare, label: t("toolbar.kinds.note") },
    image: { icon: ImageIcon, label: t("toolbar.kinds.image") },
    whiteout: { icon: Eraser, label: t("toolbar.kinds.whiteout") },
    redact: { icon: SquareSlash, label: t("toolbar.kinds.redact") },
    formfield: { icon: FormInput, label: t("toolbar.kinds.formfield") },
  };
  const selectedKind = selectedAnn ? KIND_CHIP[selectedAnn.kind] : undefined;

  // Group-aware (copies a callout's arrow + text together) — lives in the store.
  const duplicateSelected = () => {
    if (!selectedAnn?.locked) app.duplicateSelectedAnnotation();
  };

  const rotateSelected = () => {
    if (!selectedAnn || !app.selected || selectedAnn.locked) return;
    const next = ((selectedAnn.rotation ?? 0) + 90) % 360;
    app.updateAnnotation(app.selected.page, {
      ...selectedAnn,
      rotation: next === 0 ? undefined : next,
    });
  };

  const deleteSelected = () => {
    if (!selectedAnn || !app.selected || selectedAnn.locked) return;
    app.removeAnnotation(app.selected.page, selectedAnn.id);
    app.setSelected(null);
  };

  const toggleSelectedLock = () => {
    if (!selectedAnn || !app.selected) return;
    app.setMultiSelected(null);
    app.updateAnnotation(app.selected.page, {
      ...selectedAnn,
      locked: selectedAnn.locked ? undefined : true,
    });
  };

  // When a box is being edited, the B/I/U/S/font/size/color controls reflect
  // the CURRENT SELECTION's resolved style (via the active editor), not the
  // box-level style — otherwise a toggle over a run-styled selection would show
  // the wrong state and invert (e.g. can't un-bold a bolded word). `selTick`
  // re-runs this on caret/selection changes. Mixed selections → undefined,
  // shown as "off" so a click sets the whole selection.
  const liveEditor =
    selectedText && activeTextEditor.current?.annId === selectedText.id
      ? activeTextEditor.current
      : null;
  // Block-format controls (headings/lists) are live only while editing the box.
  const liveBlockEditor = activeBoxDraft;
  const sel = <K extends "bold" | "italic" | "underline" | "strike">(
    key: K,
    boxVal: boolean,
  ): boolean =>
    liveEditor
      ? liveEditor.styleValue(key) ?? false
      : (activeBoxDraft?.boxValue(key) ?? boxVal);

  const fontFamily =
    (liveEditor?.styleValue("fontFamily")) ??
    activeBoxDraft?.boxValue("fontFamily") ??
    selectedText?.fontFamily ??
    app.fontFamily;
  const isBold = sel("bold", selectedText ? !!selectedText.bold : app.fontBold);
  const isItalic = sel("italic", selectedText ? !!selectedText.italic : app.fontItalic);
  const isUnderline = sel("underline", selectedText ? !!selectedText.underline : app.fontUnderline);
  const isStrike = sel("strike", selectedText ? !!selectedText.strike : app.fontStrike);
  const alignValue = activeBoxDraft?.boxValue("align") ?? selectedText?.align ?? app.textAlign;

  // A selected annotation whose color / stroke / fill the contextual row
  // edits directly (text & notes have their own handling; image/redact have
  // no style). This replaces the old floating properties popover.
  const styleAnn =
    selectedAnn &&
    ["rect", "ellipse", "line", "arrow", "polygon", "polyline", "measure", "ink", "highlight", "markup", "whiteout"].includes(selectedAnn.kind)
      ? selectedAnn
      : null;
  const styleA = styleAnn as unknown as {
    color?: string;
    strokeWidth?: number;
    fill?: string;
  } | null;
  const styleHasStroke =
    styleAnn?.kind === "rect" ||
    styleAnn?.kind === "ellipse" ||
    styleAnn?.kind === "line" ||
    styleAnn?.kind === "arrow" ||
    styleAnn?.kind === "polygon" ||
    styleAnn?.kind === "polyline" ||
    styleAnn?.kind === "measure" ||
    styleAnn?.kind === "ink";
  const styleIsFillable =
    styleAnn?.kind === "rect" ||
    styleAnn?.kind === "ellipse" ||
    styleAnn?.kind === "polygon";
  const styleColorLabel =
    styleAnn?.kind === "whiteout"
      ? t("toolbar.patch")
      : styleHasStroke
        ? t("toolbar.stroke")
        : t("toolbar.color");
  const patchStyleAnn = (p: Partial<ShapeAnnotation>) => {
    if (styleAnn && app.selected && !styleAnn.locked) {
      app.updateAnnotation(app.selected.page, { ...styleAnn, ...p } as Annotation);
    }
  };

  // A selected check / cross mark — its symbol & color are edited in the
  // contextual row (same controls as the armed tool).
  const selectedMark = selectedAnn?.kind === "mark" ? selectedAnn : null;
  const patchSelectedMark = (p: Partial<MarkAnnotation>) => {
    if (selectedMark && app.selected && !selectedMark.locked) {
      app.updateAnnotation(app.selected.page, { ...selectedMark, ...p } as Annotation);
    }
  };

  // Contextual style controls: font options only while working with text,
  // stroke width only for drawing tools (armed-tool defaults; a *selected*
  // annotation is handled by the styleAnn branch instead).
  const showFontControls = app.tool === "text" || !!selectedText;
  const showStroke = ["ink", "rect", "ellipse", "line", "arrow", "polygon", "polyline", "cloud", "measuredist", "measureperim", "measurearea", "callout"].includes(app.tool);
  const isPolyTool =
    app.tool === "polygon" || app.tool === "polyline" || app.tool === "cloud";
  const isMeasureTool =
    app.tool === "measuredist" ||
    app.tool === "measureperim" ||
    app.tool === "measurearea";
  const isMarkupTool =
    app.tool === "underline" || app.tool === "strikeout" || app.tool === "squiggly";
  const showColor =
    showFontControls || showStroke || app.tool === "highlight" || isMarkupTool;
  const showFill =
    app.tool === "rect" ||
    app.tool === "ellipse" ||
    app.tool === "polygon" ||
    app.tool === "cloud";
  const fillValue = app.toolFill;
  const setFill = (v: string | null) => app.setToolFill(v);

  // The second toolbar row appears whenever the armed tool or the current
  // selection has sub-options to show.
  const hasContextual =
    showColor ||
    showFill ||
    !!inlineEdit ||
    app.tool === "edittext" ||
    app.tool === "mark" ||
    app.tool === "link" ||
    !!selectedFormField ||
    !!app.selectedField ||
    !!selectedAnn;
  const activeEditorTool = findEditorTool(app.tool);
  const activeToolIsBasic = BASIC_EDITOR_TOOLS.some(
    (tool) => tool.key === app.tool,
  );
  const ActiveToolIcon =
    activeToolIsBasic || !activeEditorTool ? PencilRuler : activeEditorTool.icon;
  const activeToolLabel =
    activeToolIsBasic || !activeEditorTool
      ? t("toolbar.editorTools")
      : toolName(activeEditorTool);
  const openEditorTools = () => {
    window.dispatchEvent(
      new CustomEvent("pdfwb:open-sidebar-panel", {
        detail: { panel: "editor-tools" },
      }),
    );
  };

  return (
    // data-ann-controls: pressing toolbar controls must not deselect the
    // annotation or dismiss its popover (see AnnotationItem's onOpenChange).
    <TooltipProvider delay={350}>
    {/* relative + z-40: the contextual row below is an absolute overlay that
        drops over the document (viewer internals go up to z-30) instead of
        taking layout height — so arming/disarming a tool never shifts the page. */}
    <div data-ann-controls className="relative z-40 border-b bg-background/95 backdrop-blur">
    <div
      role="toolbar"
      aria-label={t("toolbar.ariaLabel")}
      className="flex items-center gap-1 px-3 py-1.5"
    >
      {/* tools (scroll/slide horizontally instead of wrapping) */}
      <DragScroll className="flex-1">
        <ToggleGroup
          value={basicToolValue}
          onValueChange={handleToolChange}
          className="flex items-center gap-1 bg-transparent p-0"
          aria-label={t("toolbar.basicTools")}
        >
          {BASIC_EDITOR_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <div
                key={tool.key}
                className={cn(
                  "flex shrink-0 items-center gap-1",
                  tool.key === "pan" && "hidden sm:flex",
                )}
              >
                <Tip label={toolName(tool)} desc={toolDesc(tool)} shortcut={tool.shortcut}>
                  <ToggleGroupItem
                    value={tool.key}
                    aria-label={toolName(tool)}
                    className="h-8 w-8 rounded-md data-[pressed]:!bg-primary data-[pressed]:!text-primary-foreground"
                  >
                    <Icon className="h-4 w-4" />
                  </ToggleGroupItem>
                </Tip>
              </div>
            );
          })}
        </ToggleGroup>
        <Separator orientation="vertical" className="mx-1 h-6 shrink-0" />
        <Tip
          label={activeToolLabel}
          desc={
            activeToolIsBasic
              ? t("toolbar.editorToolsDescription")
              : activeEditorTool && toolDesc(activeEditorTool)
          }
          shortcut={activeToolIsBasic ? undefined : activeEditorTool?.shortcut}
        >
          <button
            type="button"
            aria-label={activeToolLabel}
            aria-pressed={!activeToolIsBasic && !!activeEditorTool}
            onClick={openEditorTools}
            className={cn(
              "flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors",
              !activeToolIsBasic && activeEditorTool
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <ActiveToolIcon className="h-4 w-4" />
            <span>{activeToolLabel}</span>
            <ChevronDown className="h-3 w-3 -rotate-90 opacity-70" />
          </button>
        </Tip>
      </DragScroll>

      {/* pinned right — always reachable, never scrolls off */}
      <Separator orientation="vertical" className="mx-1 h-6 shrink-0" />

      <Tip label={t("toolbar.undo")} shortcut="Ctrl+Z">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground"
          disabled={!app.canUndo}
          onClick={app.undo}
        >
          <Undo2 className="h-4 w-4" />
        </Button>
      </Tip>
      <Tip label={t("toolbar.redo")} shortcut="Ctrl+Shift+Z">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground"
          disabled={!app.canRedo}
          onClick={app.redo}
        >
          <Redo2 className="h-4 w-4" />
        </Button>
      </Tip>

      <div className="flex shrink-0 items-center gap-1">
        {app.activeProtected && (
          <Tip
            label={
              app.docPermissions.restricted
                ? t("toolbar.restrictedDocument")
                : app.activeWrapped
                  ? t("toolbar.lockedDocument")
                  : t("toolbar.encryptedDocument")
            }
            desc={
              app.docPermissions.restricted
                ? t("toolbar.restrictedDescription")
                : app.activeWrapped
                  ? t("toolbar.lockedDescription")
                  : t("toolbar.encryptedDescription")
            }
          >
            <button
              onClick={() => app.setSecurityModalOpen(true)}
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors",
                app.docPermissions.restricted
                  ? "bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-400"
                  : "bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-400",
              )}
            >
              <Lock className="h-3.5 w-3.5" />
              {app.docPermissions.restricted
                ? t("toolbar.restricted")
                : app.activeWrapped
                  ? t("toolbar.locked")
                  : t("toolbar.protected")}
            </button>
          </Tip>
        )}
        {app.tool === "redact" && app.redactCount === 0 && (
          <span className="rounded-md bg-red-500/10 px-2 py-1 text-xs font-medium text-red-600 dark:text-red-400">
            {t("toolbar.redactHint")}
          </span>
        )}
        {app.redactCount > 0 && (
          <Tip
            label={t("toolbar.applyRedactionsTitle")}
            desc={t("toolbar.applyRedactionsDescription")}
          >
            <Button
              size="sm"
              className="h-7 gap-1.5 bg-red-600 text-xs text-white hover:bg-red-700"
              onClick={app.applyRedactions}
            >
              <SquareSlash className="h-3.5 w-3.5" />
              {t("toolbar.applyRedactions", { count: app.redactCount })}
            </Button>
          </Tip>
        )}
        {app.pendingStamp && (
          <span className="rounded-md bg-blue-500/10 px-2 py-1 text-xs font-medium text-blue-600 dark:text-blue-400">
            {t("toolbar.placeStampHint")}
          </span>
        )}
      </div>
    </div>

    {/* sub-options — contextual to the armed tool / selection. Always mounted
        (its content is empty when hasContextual is false, so nothing stays
        tabbable) and shown as an overlay sliding down over the document. */}
      <div
        aria-hidden={!hasContextual}
        className={cn(
          "absolute inset-x-0 top-full flex items-center gap-1.5 border-b border-t border-t-border/60 bg-background/95 px-3 py-1.5 shadow-sm backdrop-blur transition-all duration-200 ease-out",
          hasContextual
            ? "translate-y-0 opacity-100"
            : "pointer-events-none -translate-y-2 opacity-0",
        )}
      >
      <DragScroll className="flex-1 gap-1.5">
        {selectedKind && (
          <>
            {/* Selection chip — what the following controls apply to. */}
            <div className="flex shrink-0 items-center gap-1.5 rounded-lg bg-muted px-2 py-1 text-xs font-medium text-foreground">
              <selectedKind.icon className="h-3.5 w-3.5" />
              {selectedKind.label}
            </div>
            <Separator orientation="vertical" className="mx-0.5 h-6 shrink-0" />
          </>
        )}
        {selectedAnn?.locked ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Lock className="h-3.5 w-3.5 text-amber-600" />
            {t("toolbar.objectLocked")}
          </span>
        ) : inlineEdit || (app.tool === "edittext" && !selectedText) ? (
          // An open PDF-text edit owns this row under ANY tool (it is also
          // started by double-click in Move/select). A custom text box opened
          // from the Edit text tool falls through to its own text controls.
          inlineEdit ? (
            // Editing a real text run: same look as TextStyleControls (family ·
            // size | B I | color), but on NATIVE controls (see NativeSelect) so
            // no portal steals focus. Tagged so the inline editor keeps focus
            // for THESE controls only — clicking Undo/Redo or a tool elsewhere
            // in the toolbar commits the edit first.
            <div data-inline-edit-controls className="flex items-center gap-1.5">
              {/* "Original" keeps the document's embedded face (bold/italic are
                  then synthesized on it); picking a family below is an explicit
                  font replacement — never triggered by accident. */}
              <NativeSelect
                value={inlineEdit.family}
                disabled={inlineEdit.saving}
                onChange={(e) => inlineEdit.setFamily(e.target.value)}
                aria-label={t("toolbar.fontFamily")}
                title={
                  inlineEdit.fontName
                    ? t("toolbar.documentFont", { font: inlineEdit.fontName })
                    : undefined
                }
                className="w-44"
              >
                <option value="original">
                  {inlineEdit.fontName
                    ? t("toolbar.originalFontNamed", { font: inlineEdit.fontName })
                    : t("toolbar.originalFont")}
                </option>
                {FONT_OPTIONS.map((f) => (
                  <option key={f.v} value={f.v}>
                    {t("toolbar.replaceFont", { font: f.label })}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                value={String(inlineEdit.sizePt)}
                disabled={inlineEdit.saving}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  inlineEdit.setSizePt(() => n);
                }}
                aria-label={t("toolbar.fontSize")}
                className="w-[4.75rem]"
              >
                {[...new Set([...FONT_SIZES, inlineEdit.sizePt])]
                  .sort((a, b) => a - b)
                  .map((s) => (
                    <option key={s} value={s}>
                      {s}pt
                    </option>
                  ))}
              </NativeSelect>
              <Separator orientation="vertical" className="mx-0.5 h-6" />
              <StyleToggle
                label={t("toolbar.bold")}
                icon={Bold}
                pressed={inlineEdit.bold}
                disabled={inlineEdit.saving}
                onPressedChange={() => inlineEdit.toggleBold()}
              />
              <StyleToggle
                label={t("toolbar.italic")}
                icon={Italic}
                pressed={inlineEdit.italic}
                disabled={inlineEdit.saving}
                onPressedChange={() => inlineEdit.toggleItalic()}
              />
              <Separator orientation="vertical" className="mx-0.5 h-6" />
              <ColorSwatch
                value={inlineEdit.colorHex}
                disabled={inlineEdit.saving}
                onChange={inlineEdit.setColorHex}
                title={t("toolbar.textColor")}
              />
              <Separator orientation="vertical" className="mx-0.5 h-6" />
              <span className="whitespace-nowrap text-[11px] text-muted-foreground">
                {inlineEdit.commitHint}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {/* Edit scope: what a click opens — one line (styles stay
                  line-local, the old behavior), the detected paragraph, or
                  the whole contiguous text block. */}
              <ToggleGroup
                value={[app.editTextScope]}
                onValueChange={(v) =>
                  v[0] && app.setEditTextScope(v[0] as EditTextScope)
                }
                aria-label={t("toolbar.editScope")}
                className="shrink-0"
              >
                <Tip label={t("toolbar.scopeLine")} desc={t("toolbar.scopeLineDescription")}>
                  <ToggleGroupItem
                    value="line"
                    aria-label={t("toolbar.scopeLineAria")}
                    className="h-7 w-auto px-2.5 text-xs"
                  >
                    {t("toolbar.scopeLine")}
                  </ToggleGroupItem>
                </Tip>
                <Tip label={t("toolbar.scopeParagraph")} desc={t("toolbar.scopeParagraphDescription")}>
                  <ToggleGroupItem
                    value="paragraph"
                    aria-label={t("toolbar.scopeParagraphAria")}
                    className="h-7 w-auto px-2.5 text-xs"
                  >
                    {t("toolbar.scopeParagraph")}
                  </ToggleGroupItem>
                </Tip>
                <Tip
                  label={t("toolbar.scopeBlock")}
                  desc={t("toolbar.scopeBlockDescription")}
                >
                  <ToggleGroupItem
                    value="block"
                    aria-label={t("toolbar.scopeBlockAria")}
                    className="h-7 w-auto px-2.5 text-xs"
                  >
                    {t("toolbar.scopeBlock")}
                  </ToggleGroupItem>
                </Tip>
              </ToggleGroup>
              <Separator orientation="vertical" className="h-6 shrink-0" />
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <TextCursorInput className="h-3.5 w-3.5 shrink-0" />
                <span>{t("toolbar.editTextHint")}</span>
              </div>
            </div>
          )
        ) : showFontControls ? (
          <>
          <TextStyleControls
            value={{
              color:
                liveEditor?.styleValue("color") ??
                activeBoxDraft?.boxValue("color") ??
                selectedText?.color ??
                app.fontColor,
              fontFamily,
              fontSize:
                liveEditor?.styleValue("fontSize") ??
                activeBoxDraft?.boxValue("fontSize") ??
                selectedText?.fontSize ??
                app.fontSize,
              bold: isBold,
              italic: isItalic,
              underline: isUnderline,
              strike: isStrike,
              align: alignValue,
              lineHeight: selectedText?.lineHeight ?? app.lineHeight,
              letterSpacing: selectedText?.letterSpacing ?? app.letterSpacing,
            }}
            onPatch={(p) => {
              // Tool defaults follow the last choice so new boxes match.
              if (p.color !== undefined) app.setFontColor(p.color);
              if (p.fontFamily !== undefined) app.setFontFamily(p.fontFamily);
              if (p.fontSize !== undefined) app.setFontSize(p.fontSize);
              if (p.bold !== undefined) app.setFontBold(p.bold);
              if (p.italic !== undefined) app.setFontItalic(p.italic);
              if (p.underline !== undefined) app.setFontUnderline(p.underline);
              if (p.strike !== undefined) app.setFontStrike(p.strike);
              if (p.align !== undefined) app.setTextAlign(p.align);
              if (p.lineHeight !== undefined) app.setLineHeight(p.lineHeight);
              if (p.letterSpacing !== undefined) app.setLetterSpacing(p.letterSpacing);
              // Alignment, line-height & letter-spacing are whole-box properties —
              // always patch the annotation directly, never the run selection.
              const { align, lineHeight, letterSpacing, ...runPatch } = p;
              if (align !== undefined) patchSelectedText({ align });
              if (lineHeight !== undefined) patchSelectedText({ lineHeight });
              if (letterSpacing !== undefined) patchSelectedText({ letterSpacing });
              if (!Object.keys(runPatch).length) return;
              // Editing a box → style its current selection; an empty box has
              // nothing to style yet (returns false) → patch the box itself.
              const editor = activeTextEditor.current;
              if (
                editor &&
                selectedText &&
                editor.annId === selectedText.id &&
                editor.applyStyle(runPatch)
              ) {
                return;
              }
              patchSelectedText({
                ...runPatch,
                ...(runPatch.fontFamily !== undefined ? { displayFontCss: undefined } : {}),
              });
            }}
          />
          {liveBlockEditor && (
            <>
              <Separator orientation="vertical" className="mx-0.5 h-6 shrink-0" />
              <BlockFormatControls
                state={liveBlockEditor.state()}
                setKind={(k) => {
                  liveBlockEditor.setKind(k);
                  bumpSel();
                }}
                toggleList={(l) => {
                  liveBlockEditor.toggleList(l);
                  bumpSel();
                }}
                indent={() => {
                  liveBlockEditor.indent();
                  bumpSel();
                }}
                outdent={() => {
                  liveBlockEditor.outdent();
                  bumpSel();
                }}
              />
            </>
          )}
          {selectedText && (
            <>
              <Separator orientation="vertical" className="mx-0.5 h-6 shrink-0" />
              <TextLinkControl ann={selectedText} onPatch={patchSelectedText} />
            </>
          )}
          </>
        ) : styleAnn ? (
          // A selected shape / drawing / highlight / whiteout — edit it directly.
          <>
            <ColorSwatch
              value={styleA?.color ?? (styleAnn.kind === "whiteout" ? "#ffffff" : "#111111")}
              onChange={(v) => patchStyleAnn({ color: v })}
              title={styleColorLabel}
            />
            {styleHasStroke && (
              <StrokeWidthSelect
                value={styleA?.strokeWidth ?? 2}
                onChange={(w) => patchStyleAnn({ strokeWidth: w })}
              />
            )}
            {styleIsFillable && (
              <FillControl
                value={styleA?.fill ?? null}
                onChange={(c) => patchStyleAnn({ fill: c ?? undefined })}
              />
            )}
          </>
        ) : selectedMark ? (
          <div className="flex items-center gap-2">
            <ToggleGroup
              value={[selectedMark.symbol]}
              onValueChange={(v) =>
                v[0] && patchSelectedMark({ symbol: v[0] as MarkSymbol })
              }
              aria-label={t("toolbar.markSymbol")}
              className="shrink-0"
            >
              <ToggleGroupItem value="check" aria-label={t("toolbar.check")} className="h-7 w-8">
                <Check className="h-4 w-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="cross" aria-label={t("toolbar.cross")} className="h-7 w-8">
                <X className="h-4 w-4" />
              </ToggleGroupItem>
            </ToggleGroup>
            <Separator orientation="vertical" className="h-6 shrink-0" />
            <ColorSwatch
              value={selectedMark.color}
              onChange={(v) => patchSelectedMark({ color: v })}
              title={t("toolbar.color")}
            />
          </div>
        ) : app.tool === "select" ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            {t("toolbar.selectHint")}
          </span>
        ) : app.tool === "highlight" ? (
          <div className="flex items-center gap-2">
            <ToggleGroup
              value={[app.highlightMode]}
              onValueChange={(v) =>
                v[0] && app.setHighlightMode(v[0] as "text" | "area")
              }
              aria-label={t("toolbar.highlighterMode")}
              className="shrink-0"
            >
              <ToggleGroupItem
                value="text"
                aria-label={t("toolbar.highlightText")}
                className="h-7 w-auto px-2.5 text-xs"
              >
                {t("toolbar.modeText")}
              </ToggleGroupItem>
              <ToggleGroupItem
                value="area"
                aria-label={t("toolbar.highlightArea")}
                className="h-7 w-auto px-2.5 text-xs"
              >
                {t("toolbar.modeArea")}
              </ToggleGroupItem>
            </ToggleGroup>
            <Separator orientation="vertical" className="h-6 shrink-0" />
            <ColorPresets
              colors={HIGHLIGHT_PRESETS}
              value={app.highlightColor}
              onChange={app.setHighlightColor}
            />
          </div>
        ) : isMarkupTool ? (
          <div className="flex items-center gap-2">
            <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:flex">
              <Highlighter className="h-3.5 w-3.5" />
              {t("toolbar.markupHint")}
            </span>
            <ColorPresets
              colors={INK_PRESETS}
              value={app.markupColor}
              onChange={app.setMarkupColor}
            />
          </div>
        ) : app.tool === "ink" ? (
          <>
            <ColorPresets
              colors={INK_PRESETS}
              value={app.toolColor}
              onChange={app.setToolColor}
            />
            <SizePresets value={app.strokeWidth} onChange={app.setStrokeWidth} />
          </>
        ) : app.tool === "mark" ? (
          <div className="flex items-center gap-2">
            <ToggleGroup
              value={[app.markSymbol]}
              onValueChange={(v) =>
                v[0] && app.setMarkSymbol(v[0] as MarkSymbol)
              }
              aria-label={t("toolbar.markSymbol")}
              className="shrink-0"
            >
              <ToggleGroupItem value="check" aria-label={t("toolbar.check")} className="h-7 w-8">
                <Check className="h-4 w-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="cross" aria-label={t("toolbar.cross")} className="h-7 w-8">
                <X className="h-4 w-4" />
              </ToggleGroupItem>
            </ToggleGroup>
            <Separator orientation="vertical" className="h-6 shrink-0" />
            <ColorSwatch value={app.markColor} onChange={app.setMarkColor} title={t("toolbar.color")} />
            <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:flex">
              {t("toolbar.markHint")}
            </span>
          </div>
        ) : app.tool === "link" ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Link2 className="h-3.5 w-3.5" />
            {t("toolbar.linkHint")}
          </span>
        ) : isMeasureTool ? (
          <>
            <ColorSwatch value={app.toolColor} onChange={app.setToolColor} title={t("toolbar.color")} />
            <Separator orientation="vertical" className="h-6 shrink-0" />
            <Button
              variant={app.measureCalibrating ? "default" : "outline"}
              size="sm"
              className="h-7 shrink-0 gap-1.5 text-xs"
              onClick={() => {
                app.setMeasureCalibrating(true);
                app.setTool("measuredist");
              }}
            >
              <Ruler className="h-3.5 w-3.5" />
              {t("toolbar.calibrate")}
            </Button>
            <span className="shrink-0 text-xs text-muted-foreground">
              {app.measureScale
                ? `1 pt = ${formatScale(app.measureScale.scale)} ${app.measureScale.unit}`
                : t("toolbar.notCalibrated")}
            </span>
            <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground lg:flex">
              {app.measureCalibrating
                ? t("toolbar.calibratingHint")
                : app.tool === "measuredist"
                  ? t("toolbar.distanceHint")
                  : t("toolbar.pointsHint")}
            </span>
          </>
        ) : isPolyTool ? (
          <>
            <ColorSwatch value={app.toolColor} onChange={app.setToolColor} title={t("toolbar.color")} />
            <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:flex">
              {t("toolbar.polyHint")}
            </span>
          </>
        ) : (
          showColor && (
            <ColorSwatch value={app.toolColor} onChange={app.setToolColor} title={t("toolbar.color")} />
          )
        )}
        {showStroke && app.tool !== "ink" && (
          <StrokeWidthSelect value={app.strokeWidth} onChange={app.setStrokeWidth} />
        )}
        {showFill && <FillControl value={fillValue} onChange={setFill} />}
        {selectedFormField && (
          <>
            <Input
              key={`name-${selectedFormField.id}`}
              defaultValue={selectedFormField.fieldName}
              aria-label={t("toolbar.fieldName")}
              placeholder={t("toolbar.fieldNamePlaceholder")}
              className="h-7 w-32 shrink-0 px-2 text-xs"
              onBlur={(e) =>
                patchSelectedFormField({
                  fieldName: e.target.value.trim() || selectedFormField.fieldName,
                })
              }
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
            {selectedFormField.fieldType === "dropdown" && (
              <Input
                key={`opts-${selectedFormField.id}`}
                defaultValue={(selectedFormField.options ?? []).join(", ")}
                aria-label={t("toolbar.dropdownOptions")}
                placeholder={t("toolbar.dropdownOptionsPlaceholder")}
                className="h-7 w-56 shrink-0 px-2 text-xs"
                onBlur={(e) =>
                  patchSelectedFormField({
                    options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean),
                  })
                }
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
            )}
            {selectedFormField.fieldType === "radio" && (
              <Input
                key={`val-${selectedFormField.id}`}
                defaultValue={selectedFormField.optionValue ?? ""}
                aria-label={t("toolbar.radioOptionValue")}
                placeholder={t("toolbar.radioOptionValuePlaceholder")}
                className="h-7 w-28 shrink-0 px-2 text-xs"
                onBlur={(e) =>
                  patchSelectedFormField({
                    optionValue: e.target.value.trim() || selectedFormField.optionValue,
                  })
                }
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
            )}
          </>
        )}
        {app.selectedField && (
          <>
            <Input
              key={`efname-${app.selectedField.key}`}
              defaultValue={
                app.fieldOps[app.selectedField.key]?.newName ??
                app.selectedField.fieldName
              }
              aria-label={t("toolbar.existingFieldName")}
              placeholder={t("toolbar.fieldNamePlaceholder")}
              className="h-7 w-32 shrink-0 px-2 text-xs"
              onBlur={(e) => {
                const v = e.target.value.trim();
                app.upsertFieldOp(app.selectedField!, {
                  newName:
                    v && v !== app.selectedField!.fieldName ? v : undefined,
                });
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
            <Button
              variant="outline"
              size="sm"
              className="h-7 shrink-0 gap-1 text-xs text-destructive hover:text-destructive"
              onClick={() => {
                app.upsertFieldOp(app.selectedField!, { deleted: true });
                app.setSelectedField(null);
              }}
            >
              {t("toolbar.deleteField")}
            </Button>
          </>
        )}
      </DragScroll>
        {selectedAnn && (
          <div className="flex shrink-0 items-center gap-1">
            <Tip label={selectedAnn.locked ? t("toolbar.unlockObject") : t("toolbar.lockObject")}>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  "h-8 w-8",
                  selectedAnn.locked
                    ? "bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                    : "text-muted-foreground",
                )}
                aria-label={selectedAnn.locked ? t("toolbar.unlockObject") : t("toolbar.lockObject")}
                aria-pressed={!!selectedAnn.locked}
                onClick={toggleSelectedLock}
              >
                {selectedAnn.locked ? (
                  <Lock className="h-4 w-4" />
                ) : (
                  <LockOpen className="h-4 w-4" />
                )}
              </Button>
            </Tip>
            {!selectedAnn.locked && ROTATABLE_KINDS.has(selectedAnn.kind) && (
              <Tip label={t("toolbar.rotate90")} desc={t("toolbar.rotateDescription")}>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  aria-label={t("toolbar.rotate90Aria")}
                  onClick={rotateSelected}
                >
                  <RotateCw className="h-4 w-4" />
                </Button>
              </Tip>
            )}
            {!selectedAnn.locked && <Tip label={t("toolbar.duplicate")}>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground"
                aria-label={t("toolbar.duplicate")}
                onClick={duplicateSelected}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </Tip>}
            {!selectedAnn.locked && <Tip label={t("toolbar.delete")}>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                aria-label={t("toolbar.delete")}
                onClick={deleteSelected}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </Tip>}
          </div>
        )}
      </div>
    </div>
    </TooltipProvider>
  );
}
