/**
 * Fill forms from a spreadsheet: the pure logic (no PDF library, no UI).
 *
 * A table of rows is matched to a form's fields; each row becomes one filled
 * copy of the form. Reading and writing the PDF itself lives in `pdftools.ts`
 * (`readFormFields`, `fillForm`).
 */

export interface DataTable {
  columns: string[];
  rows: string[][];
}

export type BulkFieldType = "text" | "checkbox" | "radio" | "dropdown" | "list";

export interface BulkField {
  name: string;
  type: BulkFieldType;
  /** Allowed values for radio groups, dropdowns and lists. */
  options?: string[];
}

/** Field name -> column index, or -1 when the field is left untouched. */
export type FieldMapping = Record<string, number>;

/** Each generated file is held in memory until the zip is written. */
export const MAX_ROWS = 1000;

/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */

const DELIMITERS = ["\t", ",", ";"] as const;

/** Pick the delimiter that splits the first line into the most cells. */
function detectDelimiter(text: string): string {
  const counts = new Map<string, number>(DELIMITERS.map((d) => [d, 0]));
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  let best: string = ",";
  let bestCount = 0;
  for (const d of DELIMITERS) {
    const n = counts.get(d)!;
    if (n > bestCount) {
      best = d;
      bestCount = n;
    }
  }
  return best;
}

/**
 * Parse CSV, TSV or semicolon-separated text (also what Excel and Google
 * Sheets put on the clipboard). Handles quoted cells, doubled quotes, line
 * breaks inside quotes and a leading byte-order mark. The first row is the
 * header; fully empty rows are dropped.
 */
export function parseDelimited(input: string): DataTable {
  const text = input.replace(/^﻿/, "");
  const delimiter = detectDelimiter(text);
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  let cellWasQuoted = false;

  const endCell = () => {
    record.push(cellWasQuoted ? cell : cell.trim());
    cell = "";
    cellWasQuoted = false;
  };
  const endRecord = () => {
    endCell();
    if (record.some((value) => value !== "")) records.push(record);
    record = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === "") {
      quoted = true;
      cellWasQuoted = true;
      cell = "";
    } else if (ch === delimiter) {
      endCell();
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRecord();
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || record.length) endRecord();

  if (!records.length) return { columns: [], rows: [] };

  const width = Math.max(...records.map((r) => r.length));
  const seen = new Map<string, number>();
  const columns = Array.from({ length: width }, (_, index) => {
    const base = (records[0][index] ?? "").trim() || `Column ${index + 1}`;
    const count = (seen.get(base.toLowerCase()) ?? 0) + 1;
    seen.set(base.toLowerCase(), count);
    return count === 1 ? base : `${base} (${count})`;
  });
  const rows = records
    .slice(1)
    .map((r) => Array.from({ length: width }, (_, index) => r[index] ?? ""));
  return { columns, rows };
}

/* ------------------------------------------------------------------ */
/* Mapping                                                             */
/* ------------------------------------------------------------------ */

/** "Full Name", "full_name" and "FULL-NAME" all compare equal. */
export function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Match each field to the column with the same name, ignoring case and punctuation. */
export function autoMap(columns: string[], fields: BulkField[]): FieldMapping {
  const byKey = new Map<string, number>();
  columns.forEach((column, index) => {
    const key = normalizeKey(column);
    if (key && !byKey.has(key)) byKey.set(key, index);
  });
  const mapping: FieldMapping = {};
  for (const field of fields) {
    mapping[field.name] = byKey.get(normalizeKey(field.name)) ?? -1;
  }
  return mapping;
}

/* ------------------------------------------------------------------ */
/* Values                                                              */
/* ------------------------------------------------------------------ */

const TRUE_WORDS = new Set(["yes", "y", "true", "t", "1", "x", "on", "checked", "✓", "✔"]);
const FALSE_WORDS = new Set(["", "no", "n", "false", "f", "0", "off", "unchecked", "-"]);

function matchOption(options: string[], raw: string): string | null {
  if (options.includes(raw)) return raw;
  const wanted = raw.trim().toLowerCase();
  return options.find((option) => option.trim().toLowerCase() === wanted) ?? null;
}

export interface RowValues {
  /** Field name -> value, in the shape `fillForm` expects. */
  values: Record<string, unknown>;
  /** Cells that could not be used as they are, in plain words. */
  issues: string[];
}

/** Turn one spreadsheet row into field values, reporting cells that do not fit. */
export function rowValues(fields: BulkField[], mapping: FieldMapping, row: string[]): RowValues {
  const values: Record<string, unknown> = {};
  const issues: string[] = [];
  for (const field of fields) {
    const column = mapping[field.name] ?? -1;
    if (column < 0) continue;
    const raw = row[column] ?? "";
    if (field.type === "text") {
      values[field.name] = raw;
    } else if (field.type === "checkbox") {
      const word = raw.trim().toLowerCase();
      if (TRUE_WORDS.has(word)) values[field.name] = true;
      else if (FALSE_WORDS.has(word)) values[field.name] = false;
      else {
        values[field.name] = false;
        issues.push(`"${field.name}": "${raw}" is not a yes/no value, left unticked`);
      }
    } else {
      if (raw.trim() === "") continue;
      const option = matchOption(field.options ?? [], raw);
      if (option === null) {
        issues.push(`"${field.name}": "${raw}" is not one of the choices, left unchanged`);
      } else {
        values[field.name] = option;
      }
    }
  }
  return { values, issues };
}

/* ------------------------------------------------------------------ */
/* File names                                                          */
/* ------------------------------------------------------------------ */

function sanitizeFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .slice(0, 120)
    .trim();
}

/**
 * Build a file name from a pattern such as `{Client}-{Invoice No}`. `{row}` is
 * the row number; any other token is a column name (case and punctuation are
 * ignored). Unknown tokens are removed. Always ends in `.pdf`.
 */
export function outputName(
  pattern: string,
  columns: string[],
  row: string[],
  rowIndex: number,
): string {
  const byKey = new Map<string, number>();
  columns.forEach((column, index) => {
    const key = normalizeKey(column);
    if (key && !byKey.has(key)) byKey.set(key, index);
  });
  const filled = pattern.replace(/\.pdf$/i, "").replace(/\{([^{}]*)\}/g, (_, token: string) => {
    const key = normalizeKey(token);
    if (key === "row") return String(rowIndex + 1);
    const column = byKey.get(key);
    return column === undefined ? "" : (row[column] ?? "");
  });
  const clean = sanitizeFileName(filled) || `row-${rowIndex + 1}`;
  return `${clean}.pdf`;
}

/** Number repeated names ("a.pdf", "a (2).pdf") so no file overwrites another. */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const base = name.replace(/\.pdf$/i, "");
    let candidate = name;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${base} (${n}).pdf`;
    used.add(candidate.toLowerCase());
    return candidate;
  });
}
