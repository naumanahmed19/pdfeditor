import type { BrowserModelConfig } from "./modelConfig";

export type EditorToolCall =
  | { name: "navigate_to_page"; arguments: { page: number } }
  | { name: "set_zoom"; arguments: { percent: number } }
  | { name: "fit_view"; arguments: { mode: "page" | "width" } }
  | { name: "search_document"; arguments: { query: string } };

export const EDITOR_TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "navigate_to_page",
      description:
        "Move the PDF viewer to a specific page. Use for go, jump, open, show, next, or previous page commands.",
      parameters: {
        type: "object",
        properties: {
          page: { type: "integer", description: "One-based destination page number." },
        },
        required: ["page"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_zoom",
      description: "Set the PDF viewer zoom percentage.",
      parameters: {
        type: "object",
        properties: {
          percent: { type: "number", description: "Zoom from 25 through 500 percent." },
        },
        required: ["percent"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fit_view",
      description: "Fit either the whole page or the page width in the viewer.",
      parameters: {
        type: "object",
        properties: {
          mode: { type: "string", enum: ["page", "width"] },
        },
        required: ["mode"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_document",
      description:
        "Search the open PDF and temporarily highlight every matching occurrence. Use for find, search, locate, or highlight occurrences. This does not modify the PDF.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Exact text or phrase to find." },
        },
        required: ["query"],
      },
    },
  },
] as const;

/** Normalize common command typos before routing, without altering PDF questions. */
export function normalizeEditorCommand(input: string): string {
  return input
    .replace(/\b(?:nevigate|naviagte|nagivate|navigete)\b/gi, "navigate")
    .replace(/\bzoon\b/gi, "zoom");
}

/** Cheap gate that avoids a second model pass for ordinary document questions. */
export function mayBeEditorCommand(input: string): boolean {
  return /\b(?:go|jump|navigate|open|show|take me|next|previous|zoom|fit|actual size|search|find|locate|highlight)\b/i.test(
    normalizeEditorCommand(input),
  );
}

export function editorToolMessages(
  model: BrowserModelConfig,
  input: string,
  state: { currentPage: number; totalPages: number; zoomPercent: number },
): Array<{ role: "system" | "user"; content: string }> {
  const stateJson = JSON.stringify(state);
  const base =
    "You route commands for a PDF editor. Call exactly one supplied tool only when the user asks the application to perform an action. " +
    "Questions about PDF content are not actions. Never invent tools or arguments. " +
    `Current editor state: ${stateJson}.`;
  const prompted =
    model.toolCalling === "prompted"
      ? // Small prompted models copy the example literally, so every example
        // carries real, filled-in arguments (a placeholder such as
        // `"arguments":{...}` came back as an empty object).
        " Reply with one JSON object and nothing else. Always fill in the arguments from the user's words. Examples:\n" +
        '"zoom to 150%" -> {"name":"set_zoom","arguments":{"percent":150}}\n' +
        '"find revenue" -> {"name":"search_document","arguments":{"query":"revenue"}}\n' +
        '"go to page 2" -> {"name":"navigate_to_page","arguments":{"page":2}}\n' +
        '"fit to width" -> {"name":"fit_view","arguments":{"mode":"width"}}\n' +
        '"what is the revenue growth?" -> {"name":"none","arguments":{}}\n' +
        `Available tools: ${JSON.stringify(EDITOR_TOOL_DEFINITIONS)}.`
      : " If no tool applies, reply with NONE.";
  return [
    { role: "system", content: base + prompted },
    { role: "user", content: normalizeEditorCommand(input) },
  ];
}

/** The first brace-balanced `{…}` in the text, ignoring braces inside strings. */
function firstJsonObject(text: string): string | undefined {
  const start = text.indexOf("{");
  if (start === -1) return undefined;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return undefined;
}

function parseJsonCall(text: string): { name?: unknown; arguments?: unknown } | null {
  const candidates = [
    text.match(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/i)?.[1],
    // The first complete object: small models often append a stray ";" or echo
    // further examples after their answer, which breaks a greedy match.
    firstJsonObject(text),
    text.match(/\{[\s\S]*\}/)?.[0],
  ].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      /* try the model-native Gemma syntax next */
    }
  }
  return null;
}

function parseGemmaCall(text: string): { name: string; arguments: Record<string, unknown> } | null {
  const match = text.match(/call:([a-z_]\w*)\s*\{([\s\S]*?)\}/i);
  if (!match) return null;
  const args: Record<string, unknown> = {};
  const argumentPattern = /(\w+)\s*:\s*(?:<escape>(.*?)<escape>|"([^"]*)"|(-?\d+(?:\.\d+)?)|([a-z_]+))/gi;
  for (const part of match[2].matchAll(argumentPattern)) {
    const value = part[2] ?? part[3] ?? part[4] ?? part[5] ?? "";
    args[part[1]] = part[4] !== undefined ? Number(value) : value;
  }
  return { name: match[1], arguments: args };
}

const TOOL_NAMES = ["navigate_to_page", "set_zoom", "fit_view", "search_document"] as const;

/** Last resort for malformed JSON such as `{"name":"set_zoom","arguments":}`. */
function parseNameOnly(text: string): { name: string; arguments: Record<string, unknown> } | null {
  const name = text.match(/"name"\s*:\s*"([a-z_]+)"/i)?.[1];
  return name ? { name, arguments: {} } : null;
}

/**
 * Small models often choose the right tool but leave its arguments empty. The
 * tool choice is the hard part; the argument is usually stated plainly in the
 * command, so read it from there instead of dropping the call.
 */
function inferArguments(
  name: string,
  input: string,
  state?: { currentPage: number; totalPages: number },
): Record<string, unknown> {
  const text = normalizeEditorCommand(input).trim();
  if (name === "set_zoom") {
    const percent = text.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)?/i)?.[1];
    if (percent) return { percent: Number(percent) };
    if (/\bactual size\b/i.test(text)) return { percent: 100 };
    return {};
  }
  if (name === "fit_view") {
    if (/\bwidth\b/i.test(text)) return { mode: "width" };
    if (/\b(?:page|whole|full|entire|height)\b/i.test(text)) return { mode: "page" };
    return {};
  }
  if (name === "navigate_to_page") {
    const page = text.match(/\b(\d{1,5})\b/)?.[1];
    if (page) return { page: Number(page) };
    if (!state) return {};
    if (/\bnext\b/i.test(text)) return { page: Math.min(state.totalPages, state.currentPage + 1) };
    if (/\b(?:previous|prev|back)\b/i.test(text)) return { page: Math.max(1, state.currentPage - 1) };
    if (/\bfirst\b/i.test(text)) return { page: 1 };
    if (/\blast\b/i.test(text)) return { page: state.totalPages };
    return {};
  }
  if (name === "search_document") {
    const quoted = text.match(/["“'‘]([^"”'’]+)["”'’]/)?.[1];
    if (quoted) return { query: quoted };
    const rest = text.match(
      /\b(?:search(?:\s+the\s+(?:document|pdf))?|find|locate|highlight|look\s+up)\b\s*(?:for\s+)?(?:all\s+|every\s+)?(?:(?:occurrences?|instances?|mentions?)\s+of\s+)?(?:the\s+(?:word|phrase|text)\s+)?(.+)$/i,
    )?.[1];
    const query = rest
      ?.replace(/\s+(?:in|within|inside)\s+(?:the|this)\s+(?:document|pdf|file|page)\b.*$/i, "")
      .replace(/[.?!]+$/, "")
      .trim();
    return query ? { query } : {};
  }
  return {};
}

/**
 * Parse and schema-check model output before it reaches editor state. When the
 * original command is supplied, a recognised tool with missing or invalid
 * arguments is completed from the command text.
 */
export function parseEditorToolCall(
  raw: string,
  input?: string,
  state?: { currentPage: number; totalPages: number },
): EditorToolCall | null {
  const parsed = parseJsonCall(raw) ?? parseGemmaCall(raw) ?? parseNameOnly(raw);
  if (!parsed || typeof parsed.name !== "string") return null;
  const args =
    parsed.arguments && typeof parsed.arguments === "object"
      ? (parsed.arguments as Record<string, unknown>)
      : {};
  const strict = validateEditorToolCall(parsed.name, args);
  if (input === undefined) return strict;
  // "next page" / "previous page" carry no number, and small models get the
  // arithmetic wrong, so the editor state decides relative moves.
  if (strict?.name === "navigate_to_page" && !/\d/.test(input)) {
    const relative = validateEditorToolCall(
      "navigate_to_page",
      inferArguments("navigate_to_page", input, state),
    );
    if (relative) return relative;
  }
  if (strict) return strict;
  if (!(TOOL_NAMES as readonly string[]).includes(parsed.name)) return null;
  return validateEditorToolCall(parsed.name, inferArguments(parsed.name, input, state));
}

function validateEditorToolCall(
  name: string,
  args: Record<string, unknown>,
): EditorToolCall | null {
  const parsed = { name };

  if (parsed.name === "navigate_to_page") {
    const page = Number(args.page);
    return Number.isSafeInteger(page) && page > 0
      ? { name: parsed.name, arguments: { page } }
      : null;
  }
  if (parsed.name === "set_zoom") {
    const percent = Number(args.percent);
    return Number.isFinite(percent) && percent >= 25 && percent <= 500
      ? { name: parsed.name, arguments: { percent } }
      : null;
  }
  if (parsed.name === "fit_view") {
    return args.mode === "page" || args.mode === "width"
      ? { name: parsed.name, arguments: { mode: args.mode } }
      : null;
  }
  if (parsed.name === "search_document") {
    const query = typeof args.query === "string" ? args.query.trim().slice(0, 500) : "";
    return query ? { name: parsed.name, arguments: { query } } : null;
  }
  return null;
}
