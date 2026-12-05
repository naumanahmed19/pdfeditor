import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileText, Lock } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../store";
import {
  MAX_ROWS,
  autoMap,
  outputName,
  parseDelimited,
  rowValues,
  uniqueNames,
  type BulkField,
  type DataTable,
  type FieldMapping,
} from "../../lib/bulkfill";
import { fillForm, mergePdfs, readFormFields } from "../../lib/pdftools";
import { canPreviewPro, setDevProPreview, useProSource } from "../../lib/pro";
import { openExternal } from "../../lib/tauri";
import { downloadBytes, downloadGeneratedZip } from "../../lib/utils";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { ProBadge } from "../ui/pro-badge";
import { Select } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { ToolPageContainer, ToolPageHeader } from "./ToolPageHeader";

const DOWNLOAD_URL = "https://pickpdf.app/download";

const TYPE_LABEL: Record<BulkField["type"], string> = {
  text: "Text",
  checkbox: "Checkbox",
  radio: "Choice",
  dropdown: "Dropdown",
  list: "List",
};

interface FormSource {
  name: string;
  bytes: Uint8Array;
  fields: BulkField[];
  signed: boolean;
}

type OutputMode = "zip" | "merged";

function describe(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

function Section({
  step,
  title,
  children,
}: {
  step: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h2 className="flex items-center gap-2 pb-3 text-sm font-semibold">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[11px] tabular-nums text-muted-foreground">
          {step}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Fill forms from a spreadsheet: one filled copy of a form per row. Anyone can
 * load a form and data, map the columns and open single rows; generating the
 * whole set is the Pro step.
 */
export function BulkFillScreen() {
  const app = useApp();
  const proSource = useProSource();
  const pro = proSource !== null;

  const [form, setForm] = useState<FormSource | null>(null);
  const [formError, setFormError] = useState("");
  const [table, setTable] = useState<DataTable | null>(null);
  const [dataName, setDataName] = useState("");
  const [pasted, setPasted] = useState("");
  const [mapping, setMapping] = useState<FieldMapping>({});
  const [rowIndex, setRowIndex] = useState(0);
  const [flatten, setFlatten] = useState(false);
  const [output, setOutput] = useState<OutputMode>("zip");
  const [pattern, setPattern] = useState("{row}");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [report, setReport] = useState<string[] | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const dataInputRef = useRef<HTMLInputElement>(null);

  const loadForm = async (name: string, bytes: Uint8Array) => {
    setFormError("");
    setReport(null);
    try {
      const { fields, signed } = await readFormFields(bytes);
      if (!fields.length) {
        setForm(null);
        setFormError(
          `${name} has no fillable fields. Add fields with the form tools in the editor, save it, then choose it here.`,
        );
        return;
      }
      setForm({ name, bytes, fields, signed });
      setPattern(`${name.replace(/\.pdf$/i, "")}-{row}`);
    } catch (error) {
      setForm(null);
      setFormError(
        /encrypt/i.test(describe(error))
          ? `${name} is password-protected. Unlock it first, then choose it here.`
          : `Couldn't read ${name}: ${describe(error)}`,
      );
    }
  };

  // Start from the open document when there is one.
  const startedFromOpenDoc = useRef(false);
  useEffect(() => {
    if (startedFromOpenDoc.current) return;
    startedFromOpenDoc.current = true;
    if (app.docBytes) void loadForm(app.docName ?? "document.pdf", app.docBytes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-match columns whenever the form or the data changes.
  useEffect(() => {
    if (form && table) setMapping(autoMap(table.columns, form.fields));
    setRowIndex(0);
    setReport(null);
  }, [form, table]);

  const useData = (text: string, name: string) => {
    const next = parseDelimited(text);
    if (!next.columns.length || !next.rows.length) {
      toast.error("That data needs a header row and at least one more row");
      return;
    }
    if (next.rows.length > MAX_ROWS) {
      toast.error(`That is ${next.rows.length} rows; the limit is ${MAX_ROWS} at a time`);
      return;
    }
    setTable(next);
    setDataName(name);
  };

  const mappedCount = form ? form.fields.filter((f) => (mapping[f.name] ?? -1) >= 0).length : 0;
  const row = table?.rows[rowIndex];
  const preview = useMemo(
    () => (form && row ? rowValues(form.fields, mapping, row) : null),
    [form, mapping, row],
  );
  const ready = !!form && !!table && mappedCount > 0;
  // Copies of one form share field names, so they can only be merged flat.
  const flattenOutput = flatten || output === "merged";

  const openRow = async () => {
    if (!form || !table || !row || !preview) return;
    setBusy(true);
    try {
      const bytes = await fillForm(form.bytes, preview.values, { flatten });
      await app.openBytes(bytes, outputName(pattern, table.columns, row, rowIndex));
      toast.success(`Row ${rowIndex + 1} opened`);
    } catch (error) {
      toast.error(`Could not fill row ${rowIndex + 1}: ${describe(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const generate = async () => {
    // The button is locked without Pro; this guard is the actual gate.
    if (!pro || !form || !table || !ready) return;
    const total = table.rows.length;
    const base = form.name.replace(/\.pdf$/i, "");
    const names = uniqueNames(
      table.rows.map((r, index) => outputName(pattern, table.columns, r, index)),
    );
    const problems: string[] = [];
    let done = 0;
    const fillRow = async (index: number): Promise<Uint8Array | null> => {
      const { values, issues } = rowValues(form.fields, mapping, table.rows[index]);
      for (const issue of issues) problems.push(`Row ${index + 1}: ${issue}`);
      try {
        const bytes = await fillForm(form.bytes, values, { flatten: flattenOutput });
        done += 1;
        return bytes;
      } catch (error) {
        problems.push(`Row ${index + 1}: not created (${describe(error)})`);
        return null;
      } finally {
        setProgress(`Filling ${index + 1}/${total}`);
      }
    };

    setBusy(true);
    setReport(null);
    setProgress(`Filling 0/${total}`);
    try {
      if (output === "merged") {
        const parts: Uint8Array[] = [];
        for (let index = 0; index < total; index++) {
          const bytes = await fillRow(index);
          if (bytes) parts.push(bytes);
        }
        if (parts.length) {
          setProgress("Merging…");
          downloadBytes(await mergePdfs(parts), `${base}-filled.pdf`);
        }
      } else {
        await downloadGeneratedZip(
          `${base}-filled.zip`,
          async (addFile) => {
            for (let index = 0; index < total; index++) {
              const bytes = await fillRow(index);
              if (bytes) addFile(names[index], bytes);
            }
            setProgress("Creating ZIP…");
          },
          (percent) => setProgress(`Creating ZIP ${Math.round(percent)}%`),
        );
      }
      setReport(problems);
      if (done === 0) toast.error("No documents were created");
      else if (problems.length) toast.warning(`Created ${done} of ${total}; some rows need a look`);
      else toast.success(`Created ${done} filled document${done === 1 ? "" : "s"}`);
    } catch (error) {
      toast.error(`Could not finish: ${describe(error)}`);
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <div className="scrollbar-soft h-full overflow-y-auto p-6">
      <ToolPageContainer>
        <ToolPageHeader
          title="Fill from spreadsheet"
          description="Fill one form many times: each row of a spreadsheet becomes its own filled PDF. Everything happens on this computer."
        />

        {!pro && (
          <div
            data-testid="pro-lock"
            className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4"
          >
            <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="min-w-48 flex-1 text-sm">
              <p className="flex items-center gap-2 font-medium">
                Filling every row is a Pro feature <ProBadge />
              </p>
              <p className="pt-0.5 text-xs text-muted-foreground">
                Match your columns and open single rows here for free. Creating the whole set in
                one go is included with the PickPDF desktop app from the Mac App Store and
                Microsoft Store.
              </p>
            </div>
            <Button size="sm" onClick={() => void openExternal(DOWNLOAD_URL)}>
              Get the desktop app
            </Button>
            {canPreviewPro && (
              <Button size="sm" variant="outline" onClick={() => setDevProPreview(true)}>
                Preview as Pro (dev only)
              </Button>
            )}
          </div>
        )}
        {proSource === "dev-preview" && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
            <span className="flex-1">Pro is unlocked by the development preview switch.</span>
            <Button size="sm" variant="outline" onClick={() => setDevProPreview(false)}>
              Lock again
            </Button>
          </div>
        )}

        <div className="space-y-4">
          <Section step={1} title="Form">
            <div className="flex flex-wrap items-center gap-3">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-40 flex-1 text-sm" data-testid="bulkfill-form">
                {form ? (
                  <>
                    <span className="font-medium">{form.name}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {form.fields.length} field{form.fields.length === 1 ? "" : "s"}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Choose a PDF with fillable fields.</span>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => pdfInputRef.current?.click()}
              >
                {form ? "Change PDF" : "Choose PDF"}
              </Button>
            </div>
            {formError && (
              <p role="alert" className="pt-3 text-xs text-destructive">
                {formError}
              </p>
            )}
            {form?.signed && (
              <p className="pt-3 text-xs text-amber-700 dark:text-amber-400">
                This form is digitally signed. The filled copies will no longer carry a valid
                signature.
              </p>
            )}
            {form && app.docBytes === form.bytes && (
              <p className="pt-3 text-xs text-muted-foreground">
                Using the open document as it was last saved. Save first if you have just added
                or changed fields.
              </p>
            )}
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              data-testid="bulkfill-pdf-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) {
                  void file
                    .arrayBuffer()
                    .then((buffer) => loadForm(file.name, new Uint8Array(buffer)));
                }
              }}
            />
          </Section>

          <Section step={2} title="Data">
            <div className="flex flex-wrap items-center gap-3">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-40 flex-1 text-sm" data-testid="bulkfill-data">
                {table ? (
                  <>
                    <span className="font-medium">{dataName}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {table.rows.length} row{table.rows.length === 1 ? "" : "s"},{" "}
                      {table.columns.length} column{table.columns.length === 1 ? "" : "s"}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    Choose a CSV file, or paste cells copied from Excel or Google Sheets. The
                    first row must be the column names.
                  </span>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => dataInputRef.current?.click()}
              >
                {table ? "Change file" : "Choose CSV"}
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2 pt-3">
              <Textarea
                aria-label="Paste spreadsheet cells"
                placeholder="…or paste cells here"
                rows={2}
                className="min-w-48 flex-1 font-mono text-xs"
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !pasted.trim()}
                onClick={() => useData(pasted, "Pasted data")}
              >
                Use pasted data
              </Button>
            </div>
            <input
              ref={dataInputRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
              className="hidden"
              data-testid="bulkfill-data-input"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void file.text().then((text) => useData(text, file.name));
              }}
            />
          </Section>

          {form && table && (
            <Section step={3} title="Match columns to fields">
              <div className="flex flex-wrap items-center gap-2 pb-3 text-xs text-muted-foreground">
                <span className="flex-1">
                  {mappedCount} of {form.fields.length} fields matched. Unmatched fields are left
                  as they are in the form.
                </span>
                <span className="tabular-nums">
                  Showing row {rowIndex + 1} of {table.rows.length}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Previous row"
                  disabled={rowIndex === 0}
                  onClick={() => setRowIndex((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Next row"
                  disabled={rowIndex >= table.rows.length - 1}
                  onClick={() => setRowIndex((i) => Math.min(table.rows.length - 1, i + 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
              <div className="scrollbar-soft max-h-96 overflow-y-auto rounded-lg border">
                <table className="w-full text-sm" data-testid="bulkfill-mapping">
                  <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Field</th>
                      <th className="px-3 py-2 font-medium">Column</th>
                      <th className="px-3 py-2 font-medium">Value in this row</th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.fields.map((field) => {
                      const column = mapping[field.name] ?? -1;
                      return (
                        <tr key={field.name} className="border-t">
                          <td className="px-3 py-1.5">
                            <span className="font-medium">{field.name}</span>
                            <span className="pl-2 text-xs text-muted-foreground">
                              {TYPE_LABEL[field.type]}
                            </span>
                          </td>
                          <td className="px-3 py-1.5">
                            <Select
                              aria-label={`Column for ${field.name}`}
                              className="h-8 w-48"
                              value={String(column)}
                              disabled={busy}
                              onChange={(event) =>
                                setMapping((current) => ({
                                  ...current,
                                  [field.name]: Number(event.target.value),
                                }))
                              }
                            >
                              <option value="-1">Leave as is</option>
                              {table.columns.map((name, index) => (
                                <option key={index} value={String(index)}>
                                  {name}
                                </option>
                              ))}
                            </Select>
                          </td>
                          <td className="max-w-48 truncate px-3 py-1.5 text-muted-foreground">
                            {column >= 0 ? (row?.[column] ?? "") : ""}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {preview && preview.issues.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 pt-3 text-xs text-amber-700 dark:text-amber-400">
                  {preview.issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              )}
              <div className="pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || !ready}
                  onClick={() => void openRow()}
                >
                  Open this row in the editor
                </Button>
              </div>
            </Section>
          )}

          {form && table && (
            <Section step={4} title="Create the documents">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-medium">
                  <span>Save as</span>
                  <Select
                    aria-label="Save as"
                    className="h-9 w-full"
                    value={output}
                    disabled={busy}
                    onChange={(event) => setOutput(event.target.value as OutputMode)}
                  >
                    <option value="zip">Separate PDFs (zip)</option>
                    <option value="merged">One combined PDF</option>
                  </Select>
                </label>
                <label className="space-y-1 text-xs font-medium">
                  <span>File names</span>
                  <Input
                    aria-label="File names"
                    className="h-9"
                    value={pattern}
                    disabled={busy || output === "merged"}
                    onChange={(event) => setPattern(event.target.value)}
                  />
                </label>
              </div>
              <p className="pt-1.5 text-xs text-muted-foreground">
                Use {"{row}"} for the row number or a column name in braces, for example{" "}
                {`{${table.columns[0]}}`}.
              </p>
              <label className="flex items-center gap-2 pt-3 text-sm">
                <Checkbox
                  checked={flattenOutput}
                  disabled={busy || output === "merged"}
                  onCheckedChange={(checked) => setFlatten(checked === true)}
                />
                Lock the values (the copies can no longer be filled in)
              </label>
              {output === "merged" && (
                <p className="pt-1.5 text-xs text-muted-foreground">
                  A combined PDF always has its values locked, because every copy uses the same
                  field names.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 pt-4">
                <Button
                  className="gap-2"
                  disabled={busy || !ready || !pro}
                  onClick={() => void generate()}
                  data-testid="bulkfill-generate"
                >
                  {pro ? <Download className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  Create {table.rows.length} document{table.rows.length === 1 ? "" : "s"}
                  {!pro && " (Pro)"}
                </Button>
                {busy && progress && (
                  <span className="text-xs tabular-nums text-muted-foreground">{progress}</span>
                )}
                {!busy && !mappedCount && (
                  <span className="text-xs text-muted-foreground">
                    Match at least one column first.
                  </span>
                )}
              </div>
              {report && (
                <div className="pt-4 text-xs" data-testid="bulkfill-report">
                  {report.length === 0 ? (
                    <p className="text-muted-foreground">Every row was filled without problems.</p>
                  ) : (
                    <>
                      <p className="font-medium">
                        {report.length} thing{report.length === 1 ? "" : "s"} to check:
                      </p>
                      <ul className="scrollbar-soft max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 pt-1 text-muted-foreground">
                        {report.slice(0, 200).map((line, index) => (
                          <li key={index}>{line}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
            </Section>
          )}
        </div>
      </ToolPageContainer>
    </div>
  );
}
