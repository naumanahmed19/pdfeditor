import {
  Building2,
  Combine,
  Crop,
  Droplets,
  FileCheck2,
  FileOutput,
  FilePlus2,
  FileSpreadsheet,
  GitCompare,
  Hash,
  Heading,
  LayoutGrid,
  LockOpen,
  Minimize2,
  RotateCw,
  Scissors,
  type LucideIcon,
} from "lucide-react";
import type { TFunction } from "i18next";
import { foldSearchText } from "../../lib/utils";
import { type Screen } from "../../types";

export type ToolCategory = "current" | "general";
export type ToolScreen = Exclude<
  Screen,
  "viewer" | "welcome" | "templates" | "settings"
>;

export interface ToolDefinition {
  screen: ToolScreen;
  title: string;
  commandLabel?: string;
  menuLabel: string;
  description: string;
  icon: LucideIcon;
  category: ToolCategory;
  aliases?: string[];
  menuOrder: number;
  /** Paid tier this tool belongs to; omitted for free tools. */
  tier?: "pro";
}

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    screen: "organize",
    title: "Organize pages",
    menuLabel: "Organize pages",
    description: "Reorder, rotate, delete, duplicate, or insert pages.",
    icon: LayoutGrid,
    category: "current",
    aliases: ["pages"],
    menuOrder: 10,
  },
  {
    screen: "rotate",
    title: "Rotate pages",
    menuLabel: "Rotate pages…",
    description: "Turn selected pages, or the whole PDF, left, right, or upside down.",
    icon: RotateCw,
    category: "current",
    aliases: ["rotate pdf", "turn", "orientation", "landscape", "portrait"],
    menuOrder: 15,
  },
  {
    screen: "watermark",
    title: "Watermark & numbers",
    menuLabel: "Watermark & numbers",
    description: "Add watermark text or page numbers.",
    icon: Droplets,
    category: "current",
    menuOrder: 20,
  },
  {
    screen: "pagenumbers",
    title: "Page numbers",
    menuLabel: "Page numbers…",
    description: "Number every page at the bottom of the document.",
    icon: Hash,
    category: "current",
    aliases: ["add page numbers", "numbering", "paginate"],
    menuOrder: 25,
  },
  {
    screen: "headerfooter",
    title: "Headers & footers",
    menuLabel: "Headers & footers…",
    description: "Add headers, footers, dates, and Bates numbers.",
    icon: Heading,
    category: "current",
    aliases: ["bates"],
    menuOrder: 30,
  },
  {
    screen: "branding",
    title: "Branding",
    menuLabel: "Branding…",
    description: "Letterhead, cover pages, stamps, signature blocks, and templates in your firm's brand.",
    icon: Building2,
    category: "current",
    aliases: [
      "letterhead",
      "brand kit",
      "logo",
      "firm",
      "company",
      "cover page",
      "stamp",
      "watermark",
      "signature block",
      "invoice",
      "letter template",
      "white label",
    ],
    menuOrder: 32,
    tier: "pro",
  },
  {
    screen: "crop",
    title: "Crop pages",
    menuLabel: "Crop pages…",
    description: "Trim margins or crop a page region.",
    icon: Crop,
    category: "current",
    menuOrder: 40,
  },
  {
    screen: "compress",
    title: "Compress",
    menuLabel: "Compress…",
    description: "Reduce PDF size by recompressing images.",
    icon: Minimize2,
    category: "current",
    menuOrder: 50,
  },
  {
    screen: "export",
    title: "Export",
    menuLabel: "Export (Word / JPG / PNG / text)…",
    description: "Convert to Word, JPG or PNG images, HTML, or plain text.",
    icon: FileOutput,
    category: "current",
    aliases: [
      "convert",
      "pdf to jpg",
      "jpeg",
      "pdf to png",
      "pdf to word",
      "docx",
      "pdf to text",
      "pdf to html",
    ],
    menuOrder: 60,
  },
  {
    screen: "compare",
    title: "Compare documents",
    commandLabel: "Compare",
    menuLabel: "Compare documents…",
    description: "Compare the open PDF with another document.",
    icon: GitCompare,
    category: "current",
    aliases: ["diff"],
    menuOrder: 70,
  },
  {
    screen: "pdfa",
    title: "PDF/A check",
    menuLabel: "PDF/A check…",
    description: "Preflight the open PDF against PDF/A-2b rules.",
    icon: FileCheck2,
    category: "current",
    aliases: ["preflight", "archive", "validate"],
    menuOrder: 80,
  },
  {
    screen: "unlock",
    title: "Unlock PDF",
    menuLabel: "Unlock PDF…",
    description: "Remove a password or editing restrictions from the open PDF.",
    icon: LockOpen,
    category: "current",
    aliases: ["remove password", "decrypt", "unprotect", "restrictions", "security"],
    menuOrder: 90,
  },
  {
    screen: "merge",
    title: "Merge PDFs",
    menuLabel: "Merge PDFs",
    description: "Combine PDFs and images into one document.",
    icon: Combine,
    category: "general",
    aliases: ["combine"],
    menuOrder: 10,
  },
  {
    screen: "split",
    title: "Split & extract",
    menuLabel: "Split & extract",
    description: "Choose a PDF, select pages visually, or split into single pages.",
    icon: Scissors,
    category: "general",
    menuOrder: 20,
  },
  {
    screen: "createimages",
    title: "Images to PDF",
    menuLabel: "Images to PDF…",
    description: "Build a PDF from PNG or JPEG images, one page each.",
    icon: FilePlus2,
    category: "general",
    aliases: ["create pdf", "png", "jpeg", "photos", "convert"],
    menuOrder: 30,
  },
  {
    screen: "createdoc",
    title: "Word or text to PDF",
    menuLabel: "Word or text to PDF…",
    description: "Convert a .docx or plain-text file into a PDF.",
    icon: FilePlus2,
    category: "general",
    aliases: ["create pdf", "docx", "word", "text", "convert"],
    menuOrder: 40,
  },
  {
    screen: "bulkfill",
    title: "Fill from spreadsheet",
    menuLabel: "Fill from spreadsheet…",
    description: "Fill one form many times: one PDF per spreadsheet row.",
    icon: FileSpreadsheet,
    category: "general",
    aliases: ["mail merge", "bulk fill", "batch", "csv", "excel", "form", "fill forms"],
    menuOrder: 50,
    tier: "pro",
  },
];

export const CURRENT_PDF_TOOLS = TOOL_DEFINITIONS
  .filter((tool) => tool.category === "current")
  .sort((a, b) => a.menuOrder - b.menuOrder);

export const GENERAL_TOOLS = TOOL_DEFINITIONS
  .filter((tool) => tool.category === "general")
  .sort((a, b) => a.menuOrder - b.menuOrder);

export const TOOL_BY_SCREEN = Object.fromEntries(
  TOOL_DEFINITIONS.map((tool) => [tool.screen, tool]),
) as Record<ToolScreen, ToolDefinition>;

export const FILE_SCOPED_TOOL_SCREENS = new Set<Screen>(
  CURRENT_PDF_TOOLS.map((tool) => tool.screen),
);

export function matchesToolSearch(
  query: string,
  fields: ReadonlyArray<string | undefined>,
): boolean {
  const normalizedQuery = foldSearchText(query);
  if (!normalizedQuery) return true;
  return fields.some((field) => !!field && foldSearchText(field).includes(normalizedQuery));
}

export interface LocalizedToolText {
  title: string;
  menuLabel: string;
  commandLabel: string;
  description: string;
}

type Translate = TFunction;

/**
 * A tool's display text in the current UI language (keys `tools.<screen>.*`
 * in `src/i18n/locales`), falling back to the English in this registry.
 * Call from a component that uses `useTranslation()` so it re-renders when
 * the language changes.
 */
export function localizeTool(tool: ToolDefinition, t: Translate): LocalizedToolText {
  const key = `tools.${tool.screen}`;
  const title = t(`${key}.title`, { defaultValue: tool.title });
  return {
    title,
    menuLabel: t(`${key}.menuLabel`, { defaultValue: tool.menuLabel }),
    commandLabel: tool.commandLabel
      ? t(`${key}.commandLabel`, { defaultValue: tool.commandLabel })
      : title,
    description: t(`${key}.description`, { defaultValue: tool.description }),
  };
}

/**
 * Search fields for a tool: the localized text plus the English text and
 * aliases, so "merge" still finds "Combinar PDF" in Spanish.
 */
export function toolSearchFields(tool: ToolDefinition, t: Translate): string[] {
  const local = localizeTool(tool, t);
  return [
    local.title,
    local.commandLabel,
    local.menuLabel,
    local.description,
    tool.title,
    tool.commandLabel ?? "",
    tool.menuLabel,
    tool.description,
    ...(tool.aliases ?? []),
  ].filter(Boolean);
}
