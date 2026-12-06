import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  BookOpen,
  Boxes,
  CaseSensitive,
  Check,
  Circle,
  Cloud,
  Download,
  Eraser,
  FilePlus2,
  FileSignature,
  FolderOpen,
  FormInput,
  Highlighter,
  Image as ImageIcon,
  Info,
  LandPlot,
  Layers,
  Layers2,
  Link2,
  Lock,
  LockOpen,
  MessageSquare,
  MessageSquareQuote,
  Minus,
  MousePointer2,
  Move,
  MoveUpRight,
  PanelLeft,
  PaintBucket,
  Paperclip,
  Pencil,
  Pentagon,
  Printer,
  Route,
  Ruler,
  Save,
  ScanText,
  Search,
  Settings,
  Signature,
  Spline,
  Square,
  SquareSlash,
  Stamp,
  Strikethrough,
  TextCursorInput,
  Type,
  Underline,
  Waves,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { shallowEqual, useAppSelector } from "../../store";
import { makeStamp, STAMPS } from "../../lib/stamps";
import { cn, foldSearchText } from "../../lib/utils";
import type { Screen, ToolKind } from "../../types";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "../ui/command";
import { Tip } from "../ui/tooltip";
import { localizeTool, TOOL_DEFINITIONS, toolSearchFields } from "../tools/toolRegistry";
import { useTranslation } from "../../i18n";
import type { TFunction } from "i18next";

type CommandGroupId =
  | "global"
  | "document"
  | "sidebar"
  | "editor"
  | "insert";

interface PaletteCommand {
  id: string;
  group: CommandGroupId;
  label: string;
  description: string;
  icon: LucideIcon;
  shortcut?: string;
  aliases?: string[];
  disabledReason?: string;
  action: () => void | Promise<void>;
}

const GROUPS: Array<{ id: CommandGroupId; heading: string }> = [
  { id: "global", heading: "Global" },
  { id: "document", heading: "Document Tools" },
  { id: "sidebar", heading: "Sidebar & Panels" },
  { id: "editor", heading: "Editor Tools" },
  { id: "insert", heading: "Insert & Sign" },
];

const EDITOR_TOOLS: Array<{
  key: ToolKind;
  label: string;
  description: string;
  icon: LucideIcon;
  shortcut?: string;
  aliases?: string[];
  /** Palette label key when it differs from `toolbar.tools.<key>.name`. */
  labelKey?: string;
}> = [
  {
    key: "read",
    label: "Read",
    description: "Select text, copy, and follow links.",
    icon: MousePointer2,
    shortcut: "V",
    aliases: ["view", "browse"],
  },
  {
    key: "select",
    label: "Move / select",
    description: "Move annotations, native page objects, or form fields.",
    icon: Move,
    shortcut: "M",
    aliases: ["move", "objects"],
  },
  {
    key: "text",
    label: "Add text",
    description: "Place a new text box on the page.",
    icon: Type,
    shortcut: "T",
  },
  {
    key: "edittext",
    label: "Edit text",
    description: "Retype existing PDF text.",
    icon: TextCursorInput,
    shortcut: "E",
  },
  {
    key: "highlight",
    label: "Highlight",
    description: "Highlight selected text or an area.",
    icon: Highlighter,
    shortcut: "H",
  },
  {
    key: "underline",
    label: "Underline text",
    description: "Underline existing PDF text.",
    icon: Underline,
    shortcut: "U",
  },
  {
    key: "strikeout",
    label: "Strike through text",
    description: "Strike out existing PDF text.",
    icon: Strikethrough,
    shortcut: "S",
    aliases: ["strikethrough"],
  },
  {
    key: "squiggly",
    label: "Squiggly underline",
    description: "Add a squiggly underline to text.",
    icon: Waves,
  },
  {
    key: "note",
    label: "Comment",
    description: "Add a sticky note comment.",
    icon: MessageSquare,
    shortcut: "C",
    aliases: ["note"],
  },
  {
    key: "ink",
    label: "Draw",
    description: "Draw freehand ink strokes.",
    icon: Pencil,
    shortcut: "D",
    aliases: ["freehand", "pen"],
  },
  {
    key: "mark",
    label: "Check / cross",
    description: "Stamp a checkmark or cross.",
    icon: Check,
    shortcut: "Y",
    aliases: ["tick"],
  },
  {
    key: "link",
    label: "Link",
    description: "Draw a clickable link area.",
    icon: Link2,
    shortcut: "N",
  },
  {
    key: "rect",
    label: "Rectangle",
    description: "Draw a rectangle.",
    icon: Square,
    shortcut: "R",
  },
  {
    key: "ellipse",
    label: "Ellipse",
    description: "Draw an ellipse.",
    icon: Circle,
    shortcut: "O",
  },
  {
    key: "line",
    label: "Line",
    description: "Draw a straight line.",
    icon: Minus,
    shortcut: "L",
  },
  {
    key: "arrow",
    label: "Arrow",
    description: "Draw an arrow.",
    icon: MoveUpRight,
    shortcut: "A",
  },
  {
    key: "polygon",
    label: "Polygon",
    description: "Click to place corners; Enter or double-click closes.",
    icon: Pentagon,
    shortcut: "P",
  },
  {
    key: "polyline",
    label: "Polyline",
    description: "Click to place points; Enter or double-click finishes.",
    icon: Spline,
    aliases: ["multiline", "path"],
  },
  {
    key: "cloud",
    label: "Cloud",
    description: "Draw a review cloud (scalloped polygon).",
    icon: Cloud,
    aliases: ["revision", "scallop"],
  },
  {
    key: "callout",
    label: "Callout",
    description: "Draw a callout note with a pointer.",
    icon: MessageSquareQuote,
    shortcut: "K",
  },
  {
    key: "measuredist",
    labelKey: "commands.editorTools.measuredist",
    label: "Measure distance",
    description: "Click two points (or drag) to measure a distance.",
    icon: Ruler,
    aliases: ["measure", "ruler", "length", "calibrate"],
  },
  {
    key: "measureperim",
    labelKey: "commands.editorTools.measureperim",
    label: "Measure perimeter",
    description: "Click points along a path to measure its length.",
    icon: Route,
    aliases: ["measure", "perimeter"],
  },
  {
    key: "measurearea",
    labelKey: "commands.editorTools.measurearea",
    label: "Measure area",
    description: "Click corners of a region to measure its area.",
    icon: LandPlot,
    aliases: ["measure", "area", "surface"],
  },
  {
    key: "whiteout",
    label: "Whiteout",
    description: "Cover page content with a white box.",
    icon: PaintBucket,
    shortcut: "W",
  },
  {
    key: "eraser",
    label: "Eraser",
    description: "Delete annotations by clicking or dragging over them.",
    icon: Eraser,
  },
  {
    key: "redact",
    label: "Redact",
    description: "Draw boxes that permanently delete the text and images beneath when applied.",
    icon: SquareSlash,
    shortcut: "X",
  },
];

function documentScreens(t: TFunction) {
  return TOOL_DEFINITIONS.map((tool) => {
    const text = localizeTool(tool, t);
    return {
      screen: tool.screen as Screen,
      label: text.commandLabel,
      description:
        tool.tier === "pro" ? `${t("toolsMenu.pro")} · ${text.description}` : text.description,
      icon: tool.icon,
      needsPdf: tool.category === "current",
      // English names stay searchable when the UI is in another language.
      aliases: toolSearchFields(tool, t).filter((f) => f !== text.commandLabel),
    };
  });
}

function normalizeSearch(value: string): string {
  return foldSearchText(value);
}

function acronym(value: string): string {
  return normalizeSearch(value)
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join("");
}

function commandFilter(
  value: string,
  search: string,
  keywords?: string[],
): number {
  const query = normalizeSearch(search);
  if (!query) return 1;

  const fields = [value, ...(keywords ?? [])].map(normalizeSearch).filter(Boolean);
  const queryParts = query.split(/\s+/).filter(Boolean);
  if (!fields.length || !queryParts.length) return 0;

  let score = 0;
  for (const part of queryParts) {
    let partScore = 0;
    for (const field of fields) {
      const words = field.split(/\s+/).filter(Boolean);
      if (field === part) partScore = Math.max(partScore, 10);
      else if (field.startsWith(part)) partScore = Math.max(partScore, 8);
      else if (words.some((word) => word === part)) partScore = Math.max(partScore, 7);
      else if (words.some((word) => word.startsWith(part))) partScore = Math.max(partScore, 6);
      else if (acronym(field).startsWith(part)) partScore = Math.max(partScore, 5);
      else if (field.includes(part)) partScore = Math.max(partScore, 2);
    }
    if (!partScore) return 0;
    score += partScore;
  }

  return score / queryParts.length;
}

function CommandRow({
  command,
  onRun,
}: {
  command: PaletteCommand;
  onRun: (command: PaletteCommand) => void;
}) {
  const { t } = useTranslation();
  const Icon = command.icon;
  const disabled = !!command.disabledReason;

  const item = (
    <CommandItem
      value={command.label}
      keywords={command.aliases}
      disabled={disabled}
      onSelect={() => onRun(command)}
      className="group items-center gap-3"
    >
      <Icon
        className={cn(
          "h-4 w-4 text-muted-foreground transition-colors group-data-[selected=true]:text-foreground",
          disabled && "opacity-60",
        )}
      />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {command.label}
      </span>
      {command.shortcut && (
        <CommandShortcut>{command.shortcut}</CommandShortcut>
      )}
    </CommandItem>
  );

  return command.disabledReason ? (
    <Tip label={t("commands.unavailable")} desc={command.disabledReason} side="right">
      {item}
    </Tip>
  ) : (
    item
  );
}

export function CommandPalette() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const imageRef = useRef<HTMLInputElement>(null);
  const app = useAppSelector(
    (s) => ({
      activeProtected: s.activeProtected,
      aiOpen: s.aiOpen,
      applyBytesOp: s.applyBytesOp,
      docPermissions: s.docPermissions,
      downloadCurrent: s.downloadCurrent,
      folderBusy: s.folderBusy,
      formBuilder: s.formBuilder,
      isMobile: s.isMobile,
      ocrBusy: s.ocrBusy,
      openFolder: s.openFolder,
      pdf: s.pdf,
      printCurrent: s.printCurrent,
      requestConfirm: s.requestConfirm,
      requestOpen: s.requestOpen,
      runOcrText: s.runOcrText,
      saveCurrent: s.saveCurrent,
      screen: s.screen,
      setAiOpen: s.setAiOpen,
      setFormBuilder: s.setFormBuilder,
      setPendingStamp: s.setPendingStamp,
      setScreen: s.setScreen,
      setSecurityModalOpen: s.setSecurityModalOpen,
      setSelected: s.setSelected,
      setSidebarOpen: s.setSidebarOpen,
      setSignatureModalOpen: s.setSignatureModalOpen,
      setSignModalOpen: s.setSignModalOpen,
      setTool: s.setTool,
      sidebarOpen: s.sidebarOpen,
    }),
    shallowEqual,
  );

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("pdfwb:open-command-palette", onOpen);
    return () => window.removeEventListener("pdfwb:open-command-palette", onOpen);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const hasPdfReason = app.pdf ? undefined : t("commands.reasons.openPdfFirst");
  const permissionReason = t("commands.reasons.unlockPermissions");

  const toolReason = (tool: ToolKind): string | undefined => {
    if (!app.pdf) return hasPdfReason;
    const p = app.docPermissions;
    if (!p.restricted || tool === "read") return undefined;
    if (tool === "edittext" || tool === "redact") {
      return p.modify ? undefined : permissionReason;
    }
    if (tool.startsWith("form")) {
      return p.fillForms || p.modify ? undefined : permissionReason;
    }
    return p.annotate || p.modify ? undefined : permissionReason;
  };

  const annotationReason = (): string | undefined => {
    if (!app.pdf) return hasPdfReason;
    const p = app.docPermissions;
    return !p.restricted || p.annotate || p.modify ? undefined : permissionReason;
  };

  const formReason = (): string | undefined => {
    if (!app.pdf) return hasPdfReason;
    const p = app.docPermissions;
    return !p.restricted || p.fillForms || p.modify ? undefined : permissionReason;
  };

  const modifyReason = (): string | undefined => {
    if (!app.pdf) return hasPdfReason;
    const p = app.docPermissions;
    return !p.restricted || p.modify ? undefined : permissionReason;
  };

  const goToScreen = (screen: Screen) => {
    app.setScreen(screen);
    if (app.isMobile) {
      app.setSidebarOpen(false);
      app.setAiOpen(false);
    }
  };

  const activateTool = (tool: ToolKind) => {
    app.setScreen("viewer");
    app.setPendingStamp(null);
    app.setSelected(null);
    app.setTool(tool);
    if (app.isMobile) {
      app.setSidebarOpen(false);
      app.setAiOpen(false);
    }
  };

  const openSidebarPanel = (
    panel:
      | "pages"
      | "outline"
      | "comments"
      | "attachments"
      | "form"
      | "signatures"
      | "layers"
      | "objects",
  ) => {
    app.setScreen("viewer");
    app.setSidebarOpen(true);
    if (app.isMobile) app.setAiOpen(false);
    window.dispatchEvent(
      new CustomEvent("pdfwb:open-sidebar-panel", { detail: { panel } }),
    );
  };

  const pickImage = () => {
    requestAnimationFrame(() => imageRef.current?.click());
  };

  const commands = useMemo<PaletteCommand[]>(() => {
    // Label in the UI language; the English label stays searchable as an alias.
    const labelled = (
      key: string,
      aliases: string[] = [],
      options?: Record<string, unknown>,
    ) => {
      const label = t(key, { ...options });
      const english = t(key, { ...options, lng: "en" });
      return { label, aliases: english === label ? aliases : [...aliases, english] };
    };

    const globalCommands: PaletteCommand[] = [
      {
        id: "open-pdf",
        group: "global",
        ...labelled("commands.global.openPdf.label", ["file", "import"]),
        description: t("commands.global.openPdf.description"),
        icon: FolderOpen,
        shortcut: "Ctrl O",
        action: app.requestOpen,
      },
      {
        id: "new-template",
        group: "global",
        ...labelled("screens.templates", ["blank", "create"]),
        description: t("commands.global.newTemplate.description"),
        icon: FilePlus2,
        action: () => goToScreen("templates"),
      },
      {
        id: "open-folder",
        group: "global",
        ...labelled("commands.global.openFolder.label", ["sidebar folder"]),
        description: t("commands.global.openFolder.description"),
        icon: FolderOpen,
        disabledReason: app.folderBusy ? t("commands.reasons.openingFolder") : undefined,
        action: app.openFolder,
      },
      {
        id: "save",
        group: "global",
        ...labelled("commands.global.save.label"),
        description: t("commands.global.save.description"),
        icon: Save,
        shortcut: "Ctrl S",
        disabledReason: hasPdfReason,
        action: app.saveCurrent,
      },
      {
        id: "download-copy",
        group: "global",
        ...labelled("commands.global.downloadCopy.label", ["export copy"]),
        description: t("commands.global.downloadCopy.description"),
        icon: Download,
        disabledReason: hasPdfReason,
        action: app.downloadCurrent,
      },
      {
        id: "print",
        group: "global",
        ...labelled("commands.global.print.label"),
        description: t("commands.global.print.description"),
        icon: Printer,
        shortcut: "Ctrl P",
        disabledReason:
          hasPdfReason ??
          (app.docPermissions.restricted && !app.docPermissions.print
            ? t("commands.reasons.printingNotAllowed")
            : undefined),
        action: app.printCurrent,
      },
      {
        id: "document-search",
        group: "global",
        ...labelled("commands.global.search.label", ["find"]),
        description: t("commands.global.search.description"),
        icon: Search,
        shortcut: "Ctrl F",
        disabledReason: hasPdfReason,
        action: () => {
          app.setScreen("viewer");
          window.dispatchEvent(new CustomEvent("pdfwb:focus-document-search"));
        },
      },
      {
        id: "find-replace",
        group: "global",
        ...labelled("commands.global.findReplace.label", ["replace"]),
        description: t("commands.global.findReplace.description"),
        icon: CaseSensitive,
        shortcut: "Ctrl H",
        disabledReason: hasPdfReason,
        action: () => {
          app.setScreen("viewer");
          window.dispatchEvent(new CustomEvent("pdfwb:open-replace"));
        },
      },
      {
        id: "document-properties",
        group: "global",
        ...labelled("commands.global.properties.label", ["metadata"]),
        description: t("commands.global.properties.description"),
        icon: Info,
        disabledReason: hasPdfReason,
        action: () => window.dispatchEvent(new CustomEvent("pdfwb:open-properties")),
      },
      {
        id: "document-security",
        group: "global",
        ...labelled(
          app.activeProtected
            ? "commands.global.security.label"
            : "commands.global.security.protectLabel",
          ["password", "permissions", "lock"],
        ),
        description: t("commands.global.security.description"),
        icon: app.activeProtected ? LockOpen : Lock,
        disabledReason: hasPdfReason,
        action: () => app.setSecurityModalOpen(true),
      },
      {
        id: "sign-with-certificate",
        group: "global",
        ...labelled("commands.global.signCertificate.label", [
          "digital signature",
          "certificate",
          "pkcs",
          "p12",
          "pfx",
        ]),
        description: t("commands.global.signCertificate.description"),
        icon: FileSignature,
        disabledReason: hasPdfReason,
        action: () => app.setSignModalOpen(true),
      },
      {
        id: "toggle-ai",
        group: "global",
        ...labelled(app.aiOpen ? "commands.global.ai.hide" : "commands.global.ai.show", [
          "assistant",
          "chat",
        ]),
        description: t("commands.global.ai.description"),
        icon: Bot,
        action: () => {
          const next = !app.aiOpen;
          app.setAiOpen(next);
          if (next && app.isMobile) app.setSidebarOpen(false);
        },
      },
      {
        id: "settings",
        group: "global",
        ...labelled("screens.settings"),
        description: t("commands.global.settings.description"),
        icon: Settings,
        action: () => goToScreen("settings"),
      },
      {
        id: "about",
        group: "global",
        ...labelled("dialogs.about.label", ["version"]),
        description: t("commands.global.about.description"),
        icon: Info,
        action: () => window.dispatchEvent(new CustomEvent("pdfwb:open-about")),
      },
    ];

    const documentCommands: PaletteCommand[] = [
      ...documentScreens(t).map((tool) => ({
        id: `screen-${tool.screen}`,
        group: "document" as const,
        label: tool.label,
        description: tool.description,
        icon: tool.icon,
        aliases: tool.aliases,
        disabledReason: tool.needsPdf ? hasPdfReason : undefined,
        action: () => goToScreen(tool.screen),
      })),
      {
        id: "ocr",
        group: "document",
        ...labelled("commands.document.ocr.label", ["scan", "searchable"]),
        description: t("commands.document.ocr.description"),
        icon: ScanText,
        disabledReason:
          hasPdfReason ?? (app.ocrBusy ? t("commands.reasons.ocrRunning") : undefined),
        action: app.runOcrText,
      },
      {
        id: "flatten",
        group: "document",
        ...labelled("commands.document.flatten.label", ["bake"]),
        description: t("commands.document.flatten.description"),
        icon: Layers2,
        disabledReason: modifyReason(),
        action: async () => {
          const ok = await app.requestConfirm({
            title: t("commands.document.flatten.confirmTitle"),
            message: t("commands.document.flatten.confirmMessage"),
            confirmLabel: t("commands.document.flatten.confirmLabel"),
          });
          if (!ok) return;
          return app.applyBytesOp(async (bytes) => {
            const { flattenPdf } = await import("../../lib/pdfium");
            return flattenPdf(bytes);
          }, t("commands.document.flatten.done"));
        },
      },
    ];

    const sidebarCommands: PaletteCommand[] = [
      {
        id: "toggle-sidebar",
        group: "sidebar",
        ...labelled(app.sidebarOpen ? "sidebar.hideSidebar" : "sidebar.showSidebar", [
          "panel",
        ]),
        description: t("commands.sidebar.toggleDescription"),
        icon: PanelLeft,
        action: () => {
          const next = !app.sidebarOpen;
          app.setSidebarOpen(next);
          if (next && app.isMobile) app.setAiOpen(false);
        },
      },
      {
        id: "pages-panel",
        group: "sidebar",
        ...labelled("commands.sidebar.pages.label", ["thumbnails"]),
        description: t("commands.sidebar.pages.description"),
        icon: Layers2,
        disabledReason: hasPdfReason,
        action: () => openSidebarPanel("pages"),
      },
      {
        id: "outline-panel",
        group: "sidebar",
        ...labelled("commands.sidebar.outline.label", ["bookmarks"]),
        description: t("commands.sidebar.outline.description"),
        icon: BookOpen,
        disabledReason: hasPdfReason,
        action: () => openSidebarPanel("outline"),
      },
      {
        id: "comments-panel",
        group: "sidebar",
        ...labelled("commands.sidebar.comments.label", ["notes"]),
        description: t("commands.sidebar.comments.description"),
        icon: MessageSquare,
        disabledReason: hasPdfReason,
        action: () => openSidebarPanel("comments"),
      },
      {
        id: "attachments-panel",
        group: "sidebar",
        ...labelled("commands.sidebar.attachments.label", ["files"]),
        description: t("commands.sidebar.attachments.description"),
        icon: Paperclip,
        disabledReason: hasPdfReason,
        action: () => openSidebarPanel("attachments"),
      },
      {
        id: "signatures-panel",
        group: "sidebar",
        ...labelled("commands.sidebar.signatures.label", ["digital signatures", "verify", "certificate"]),
        description: t("commands.sidebar.signatures.description"),
        icon: FileSignature,
        disabledReason: hasPdfReason,
        action: () => openSidebarPanel("signatures"),
      },
      {
        id: "objects-panel",
        group: "sidebar",
        ...labelled("commands.sidebar.objects.label", ["elements", "lock objects", "object list"]),
        description: t("commands.sidebar.objects.description"),
        icon: Boxes,
        disabledReason: hasPdfReason,
        action: () => openSidebarPanel("objects"),
      },
      {
        id: "layers-panel",
        group: "sidebar",
        ...labelled("commands.sidebar.layers.label", ["ocg", "optional content", "layer visibility"]),
        description: t("commands.sidebar.layers.description"),
        icon: Layers,
        disabledReason: hasPdfReason,
        action: () => openSidebarPanel("layers"),
      },
      {
        id: "form-builder-panel",
        group: "sidebar",
        ...labelled("commands.sidebar.formBuilder.label", ["forms", "fields"]),
        description: t("commands.sidebar.formBuilder.description"),
        icon: FormInput,
        disabledReason: formReason(),
        action: () => openSidebarPanel("form"),
      },
    ];

    const editorCommands: PaletteCommand[] = EDITOR_TOOLS.map((tool) => ({
      id: `tool-${tool.key}`,
      group: "editor",
      ...labelled(tool.labelKey ?? `toolbar.tools.${tool.key}.name`, [
        ...(tool.aliases ?? []),
        tool.label,
      ]),
      description: t(`toolbar.tools.${tool.key}.description`, {
        defaultValue: tool.description,
      }),
      icon: tool.icon,
      shortcut: tool.shortcut,
      disabledReason: toolReason(tool.key),
      action: () => activateTool(tool.key),
    }));

    const insertCommands: PaletteCommand[] = [
      {
        id: "insert-image",
        group: "insert",
        ...labelled("commands.insert.image.label", ["photo", "picture"]),
        description: t("commands.insert.image.description"),
        icon: ImageIcon,
        disabledReason: annotationReason(),
        action: pickImage,
      },
      {
        id: "insert-form-builder",
        group: "insert",
        ...labelled(
          app.formBuilder
            ? "commands.insert.formBuilder.closeLabel"
            : "commands.insert.formBuilder.label",
          ["forms", "fields"],
        ),
        description: t("commands.insert.formBuilder.description"),
        icon: FormInput,
        disabledReason: formReason(),
        action: () => {
          app.setScreen("viewer");
          app.setFormBuilder(!app.formBuilder);
        },
      },
      ...STAMPS.map((stamp) => ({
        id: `stamp-${stamp.label.toLowerCase().replace(/\s+/g, "-")}`,
        group: "insert" as const,
        // The stamp word itself is drawn into the PDF, so it stays English.
        ...labelled("commands.insert.stamp.label", ["rubber stamp", stamp.label], {
          label: stamp.label,
        }),
        description: stamp.withDate
          ? t("commands.insert.stamp.descriptionDated")
          : t("commands.insert.stamp.description"),
        icon: Stamp,
        disabledReason: annotationReason(),
        action: () => {
          const { dataUrl, aspect } = makeStamp(stamp);
          app.setScreen("viewer");
          app.setSelected(null);
          app.setPendingStamp({ dataUrl, aspect });
        },
      })),
      {
        id: "signature",
        group: "insert",
        ...labelled("commands.insert.signature.label", ["sign"]),
        description: t("commands.insert.signature.description"),
        icon: Signature,
        disabledReason: annotationReason(),
        action: () => {
          app.setScreen("viewer");
          app.setSignatureModalOpen(true);
        },
      },
    ];

    return [
      ...globalCommands,
      ...documentCommands,
      ...sidebarCommands,
      ...editorCommands,
      ...insertCommands,
    ];
  }, [
    app,
    hasPdfReason,
    t,
  ]);

  const visibleCommandGroups = useMemo(
    () =>
      GROUPS.map((group) => ({
        ...group,
        heading: t(`commands.groups.${group.id}`, { defaultValue: group.heading }),
        items: commands.filter(
          (command) => command.group === group.id && !command.disabledReason,
        ),
      })).filter((group) => group.items.length > 0),
    [commands, t],
  );

  const runCommand = (command: PaletteCommand) => {
    if (command.disabledReason) return;
    setOpen(false);
    Promise.resolve(command.action()).catch((err) => {
      toast.error(
        t("commands.commandFailed", {
          message: err instanceof Error ? err.message : t("commands.unknownError"),
        }),
      );
    });
  };

  const onImagePicked = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const image = new Image();
      image.onload = () => {
        app.setScreen("viewer");
        app.setSelected(null);
        app.setPendingStamp({
          dataUrl,
          aspect: image.height / image.width || 1,
        });
      };
      image.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      <CommandDialog open={open} onOpenChange={setOpen} filter={commandFilter}>
        <CommandInput placeholder={t("commands.searchPlaceholder")} />
        <CommandList className="max-h-[min(70vh,34rem)]">
          <CommandEmpty>{t("commands.empty")}</CommandEmpty>
          {visibleCommandGroups.map((group, index) => {
            return (
              <div key={group.id}>
                {index > 0 && <CommandSeparator />}
                <CommandGroup heading={group.heading}>
                  {group.items.map((command) => (
                    <CommandRow
                      key={command.id}
                      command={command}
                      onRun={runCommand}
                    />
                  ))}
                </CommandGroup>
              </div>
            );
          })}
        </CommandList>
        <div className="flex h-8 items-center justify-center gap-2 border-t px-3 text-[11px] text-muted-foreground">
          <span>{t("commands.footer.toolbar")}</span>
          <span className="h-1 w-1 rounded-full bg-muted-foreground/50" />
          <span>{t("commands.footer.sidebar")}</span>
          <span className="h-1 w-1 rounded-full bg-muted-foreground/50" />
          <span>{t("commands.footer.toolsMenu")}</span>
        </div>
      </CommandDialog>
      <input
        ref={imageRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(event) => {
          onImagePicked(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </>
  );
}
