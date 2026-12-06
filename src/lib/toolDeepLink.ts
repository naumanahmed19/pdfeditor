import { TOOL_DEFINITIONS, type ToolScreen } from "../components/tools/toolRegistry";

/**
 * Deep links into a tool screen: `https://open.pickpdf.app/?tool=compress`.
 *
 * Marketing pages on pickpdf.app link here so a visitor lands on the tool
 * they searched for instead of the app's home screen. The value is a tool
 * screen id from the registry, or one of the landing-page slugs below.
 */
export const TOOL_PARAM = "tool";

const TOOL_SCREENS = new Set<string>(TOOL_DEFINITIONS.map((tool) => tool.screen));

/** pickpdf.app landing-page slugs that name a task rather than a screen id. */
const SLUG_ALIASES = new Map<string, ToolScreen>(Object.entries({
  "compress-pdf": "compress",
  "merge-pdf": "merge",
  "split-pdf": "split",
  "rotate-pdf": "rotate",
  "crop-pdf": "crop",
  "organize-pdf": "organize",
  "unlock-pdf": "unlock",
  "watermark-pdf": "watermark",
  "add-page-numbers-to-pdf": "pagenumbers",
  "compare-pdf": "compare",
  "pdf-to-jpg": "export",
  "pdf-to-png": "export",
  "pdf-to-word": "export",
  "jpg-to-pdf": "createimages",
  "png-to-pdf": "createimages",
  "images-to-pdf": "createimages",
  "word-to-pdf": "createdoc",
} satisfies Record<string, ToolScreen>));

/** Resolve a `tool` query value to a tool screen, or null if it names none. */
export function resolveToolParam(value: string | null | undefined): ToolScreen | null {
  const key = value?.trim().toLowerCase();
  if (!key) return null;
  if (TOOL_SCREENS.has(key)) return key as ToolScreen;
  return SLUG_ALIASES.get(key) ?? null;
}

/** The tool screen a URL's query string asks for, if any. */
export function toolFromSearch(search: string): ToolScreen | null {
  return resolveToolParam(new URLSearchParams(search).get(TOOL_PARAM));
}

/**
 * The query string that reflects `screen`: `?tool=<screen>` on a tool screen,
 * with the parameter removed elsewhere. Other parameters are kept as they are.
 */
export function searchForScreen(search: string, screen: string): string {
  const params = new URLSearchParams(search);
  if (TOOL_SCREENS.has(screen)) params.set(TOOL_PARAM, screen);
  else params.delete(TOOL_PARAM);
  const next = params.toString();
  return next ? `?${next}` : "";
}
