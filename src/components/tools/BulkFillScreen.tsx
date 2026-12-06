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
import i18n, { useTranslation } from "../../i18n";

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
  return error instanceof Error ? error.message : i18n.t("bulkFill.unknownError");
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
  const { t } = useTranslation();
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
        setFormError(t("bulkFill.form.noFields", { name }));
        return;
      }
      setForm({ name, bytes, fields, signed });
      setPattern(`${name.replace(/\.pdf$/i, "")}-{row}`);
    } catch (error) {
      setForm(null);
      setFormError(
        /encrypt/i.test(describe(error))
          ? t("bulkFill.form.passwordProtected", { name })
          : t("bulkFill.form.readFailed", { name, error: describe(error) }),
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
      toast.error(t("bulkFill.data.needsHeader"));
      return;
    }
    if (next.rows.length > MAX_ROWS) {
      toast.error(t("bulkFill.data.tooManyRows", { count: next.rows.length, max: MAX_ROWS }));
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
      toast.success(t("bulkFill.match.rowOpened", { row: rowIndex + 1 }));
    } catch (error) {
      toast.error(t("bulkFill.match.rowFailed", { row: rowIndex + 1, error: describe(error) }));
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
      for (const issue of issues) problems.push(t("bulkFill.create.rowIssue", { row: index + 1, issue }));
      try {
        const bytes = await fillForm(form.bytes, values, { flatten: flattenOutput });
        done += 1;
        return bytes;
      } catch (error) {
        problems.push(t("bulkFill.create.rowNotCreated", { row: index + 1, error: describe(error) }));
        return null;
      } finally {
        setProgress(t("bulkFill.create.filling", { done: index + 1, total }));
      }
    };

    setBusy(true);
    setReport(null);
    setProgress(t("bulkFill.create.filling", { done: 0, total }));
    try {
      if (output === "merged") {
        const parts: Uint8Array[] = [];
        for (let index = 0; index < total; index++) {
          const bytes = await fillRow(index);
          if (bytes) parts.push(bytes);
        }
        if (parts.length) {
          setProgress(t("bulkFill.create.merging"));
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
            setProgress(t("bulkFill.create.creatingZip"));
          },
          (percent) => setProgress(t("bulkFill.create.creatingZipPercent", { percent: Math.round(percent) })),
        );
      }
      setReport(problems);
      if (done === 0) toast.error(t("bulkFill.create.noneCreated"));
      else if (problems.length) toast.warning(t("bulkFill.create.partial", { done, total }));
      else toast.success(t("bulkFill.create.created", { count: done }));
    } catch (error) {
      toast.error(t("bulkFill.create.failed", { error: describe(error) }));
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <div className="scrollbar-soft h-full overflow-y-auto p-6">
      <ToolPageContainer>
        <ToolPageHeader
          title={t("bulkFill.title")}
          description={t("bulkFill.description")}
        />

        {!pro && (
          <div
            data-testid="pro-lock"
            className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4"
          >
            <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="min-w-48 flex-1 text-sm">
              <p className="flex items-center gap-2 font-medium">
                {t("bulkFill.pro.title")} <ProBadge />
              </p>
              <p className="pt-0.5 text-xs text-muted-foreground">
                {t("bulkFill.pro.body")}
              </p>
            </div>
            <Button size="sm" onClick={() => void openExternal(DOWNLOAD_URL)}>
              {t("bulkFill.pro.getDesktopApp")}
            </Button>
            {canPreviewPro && (
              <Button size="sm" variant="outline" onClick={() => setDevProPreview(true)}>
                {t("bulkFill.pro.previewAsPro")}
              </Button>
            )}
          </div>
        )}
        {proSource === "dev-preview" && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
            <span className="flex-1">{t("bulkFill.pro.devUnlocked")}</span>
            <Button size="sm" variant="outline" onClick={() => setDevProPreview(false)}>
              {t("bulkFill.pro.lockAgain")}
            </Button>
          </div>
        )}

        <div className="space-y-4">
          <Section step={1} title={t("bulkFill.form.title")}>
            <div className="flex flex-wrap items-center gap-3">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-40 flex-1 text-sm" data-testid="bulkfill-form">
                {form ? (
                  <>
                    <span className="font-medium">{form.name}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {t("bulkFill.form.fields", { count: form.fields.length })}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">{t("bulkFill.form.choosePrompt")}</span>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => pdfInputRef.current?.click()}
              >
                {form ? t("bulkFill.form.changePdf") : t("bulkFill.form.choosePdf")}
              </Button>
            </div>
            {formError && (
              <p role="alert" className="pt-3 text-xs text-destructive">
                {formError}
              </p>
            )}
            {form?.signed && (
              <p className="pt-3 text-xs text-amber-700 dark:text-amber-400">
                {t("bulkFill.form.signed")}
              </p>
            )}
            {form && app.docBytes === form.bytes && (
              <p className="pt-3 text-xs text-muted-foreground">
                {t("bulkFill.form.usingOpenDoc")}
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

          <Section step={2} title={t("bulkFill.data.title")}>
            <div className="flex flex-wrap items-center gap-3">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-40 flex-1 text-sm" data-testid="bulkfill-data">
                {table ? (
                  <>
                    <span className="font-medium">{dataName}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {t("bulkFill.data.rows", { count: table.rows.length })},{" "}
                      {t("bulkFill.data.columns", { count: table.columns.length })}
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    {t("bulkFill.data.choosePrompt")}
                  </span>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => dataInputRef.current?.click()}
              >
                {table ? t("bulkFill.data.changeFile") : t("bulkFill.data.chooseCsv")}
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-2 pt-3">
              <Textarea
                aria-label={t("bulkFill.data.pasteAria")}
                placeholder={t("bulkFill.data.pastePlaceholder")}
                rows={2}
                className="min-w-48 flex-1 font-mono text-xs"
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !pasted.trim()}
                onClick={() => useData(pasted, t("bulkFill.data.pastedName"))}
              >
                {t("bulkFill.data.usePasted")}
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
            <Section step={3} title={t("bulkFill.match.title")}>
              <div className="flex flex-wrap items-center gap-2 pb-3 text-xs text-muted-foreground">
                <span className="flex-1">
                  {t("bulkFill.match.matched", { mapped: mappedCount, total: form.fields.length })}
                </span>
                <span className="tabular-nums">
                  {t("bulkFill.match.showingRow", { row: rowIndex + 1, total: table.rows.length })}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={t("bulkFill.match.previousRow")}
                  disabled={rowIndex === 0}
                  onClick={() => setRowIndex((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={t("bulkFill.match.nextRow")}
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
                      <th className="px-3 py-2 font-medium">{t("bulkFill.match.field")}</th>
                      <th className="px-3 py-2 font-medium">{t("bulkFill.match.column")}</th>
                      <th className="px-3 py-2 font-medium">{t("bulkFill.match.value")}</th>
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
                              {t(`bulkFill.types.${field.type}`, { defaultValue: TYPE_LABEL[field.type] })}
                            </span>
                          </td>
                          <td className="px-3 py-1.5">
                            <Select
                              aria-label={t("bulkFill.match.columnFor", { name: field.name })}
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
                              <option value="-1">{t("bulkFill.match.leaveAsIs")}</option>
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
                  {t("bulkFill.match.openRow")}
                </Button>
              </div>
            </Section>
          )}

          {form && table && (
            <Section step={4} title={t("bulkFill.create.title")}>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-medium">
                  <span>{t("bulkFill.create.saveAs")}</span>
                  <Select
                    aria-label={t("bulkFill.create.saveAs")}
                    className="h-9 w-full"
                    value={output}
                    disabled={busy}
                    onChange={(event) => setOutput(event.target.value as OutputMode)}
                  >
                    <option value="zip">{t("bulkFill.create.separate")}</option>
                    <option value="merged">{t("bulkFill.create.combined")}</option>
                  </Select>
                </label>
                <label className="space-y-1 text-xs font-medium">
                  <span>{t("bulkFill.create.fileNames")}</span>
                  <Input
                    aria-label={t("bulkFill.create.fileNames")}
                    className="h-9"
                    value={pattern}
                    disabled={busy || output === "merged"}
                    onChange={(event) => setPattern(event.target.value)}
                  />
                </label>
              </div>
              <p className="pt-1.5 text-xs text-muted-foreground">
                {t("bulkFill.create.patternHint", { example: `{${table.columns[0]}}` })}
              </p>
              <label className="flex items-center gap-2 pt-3 text-sm">
                <Checkbox
                  checked={flattenOutput}
                  disabled={busy || output === "merged"}
                  onCheckedChange={(checked) => setFlatten(checked === true)}
                />
                {t("bulkFill.create.lockValues")}
              </label>
              {output === "merged" && (
                <p className="pt-1.5 text-xs text-muted-foreground">
                  {t("bulkFill.create.combinedLocked")}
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
                  {t("bulkFill.create.createDocuments", { count: table.rows.length })}
                  {!pro && t("bulkFill.create.proSuffix")}
                </Button>
                {busy && progress && (
                  <span className="text-xs tabular-nums text-muted-foreground">{progress}</span>
                )}
                {!busy && !mappedCount && (
                  <span className="text-xs text-muted-foreground">
                    {t("bulkFill.create.matchFirst")}
                  </span>
                )}
              </div>
              {report && (
                <div className="pt-4 text-xs" data-testid="bulkfill-report">
                  {report.length === 0 ? (
                    <p className="text-muted-foreground">{t("bulkFill.create.noProblems")}</p>
                  ) : (
                    <>
                      <p className="font-medium">
                        {t("bulkFill.create.toCheck", { count: report.length })}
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
