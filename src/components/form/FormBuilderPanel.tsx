import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  CircleDot,
  Eye,
  List,
  MousePointerClick,
  Pencil,
  PenLine,
  Plus,
  SquareCheck,
  TextCursorInput,
  Trash2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useApp } from "../../store";
import { cn, uid } from "../../lib/utils";
import { toast } from "sonner";
import {
  FIELD_DND_MIME,
  FIELD_TYPES,
  TOOL_FOR_FIELD,
  allFormFields,
  existingFieldToFormField,
  type ExistingFieldSpec,
  nextFieldName,
  paletteDrag,
  validateForm,
} from "../../lib/formbuilder";
import type {
  Annotation,
  FormFieldAnnotation,
  FormFieldType,
  TextAnnotation,
} from "../../types";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { Tip } from "../ui/tooltip";
import { useTranslation } from "../../i18n";

export const TYPE_ICON: Record<FormFieldType, LucideIcon> = {
  text: TextCursorInput,
  date: Calendar,
  checkbox: SquareCheck,
  radio: CircleDot,
  dropdown: List,
  signature: PenLine,
  button: MousePointerClick,
};

/** The form-builder sidebar: palette, snapping options, field outline
 *  (tab order), existing-field list and live validation. */
export function FormBuilderSidebar() {
  const app = useApp();
  const { t } = useTranslation();
  const [radioDialog, setRadioDialog] = useState(false);

  const issues = useMemo(() => validateForm(app.annotations), [app.annotations]);

  return (
    <div className="scrollbar-soft flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
      {/* Mode header */}
      <div className="flex items-center gap-1.5">
        <Tip label={t("forms.builder.preview")} desc={t("forms.builder.previewDescription")}>
          <Button size="sm" variant={app.formPreview ? "default" : "outline"} className="h-7 flex-1 gap-1.5 text-xs" onClick={() => app.setFormPreview(!app.formPreview)}>
            <Eye className="h-3.5 w-3.5" />
            {app.formPreview ? t("forms.builder.previewing") : t("forms.builder.preview")}
          </Button>
        </Tip>
        <Tip label={t("forms.builder.done")} desc={t("forms.builder.doneDescription")}>
          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => app.setFormBuilder(false)}>
            <X className="h-3.5 w-3.5" /> {t("forms.builder.done")}
          </Button>
        </Tip>
      </div>

      {/* Palette */}
      <section>
        <PanelHeading>{t("forms.builder.addFields")}</PanelHeading>
        <div className="grid grid-cols-2 gap-1">
          {FIELD_TYPES.map((m) => {
            const Icon = TYPE_ICON[m.type];
            const armed = app.tool === TOOL_FOR_FIELD[m.type];
            const label = t(`forms.palette.${m.type}`, { defaultValue: m.label });
            return (
              <Tip key={m.type} label={label} desc={t(m.small ? "forms.builder.placeDescriptionArmed" : "forms.builder.placeDescription")}>
                <button
                draggable
                onDragStart={(e) => {
                  paletteDrag.type = m.type;
                  e.dataTransfer.effectAllowed = "copy";
                  e.dataTransfer.setData(FIELD_DND_MIME, m.type);
                }}
                onDragEnd={() => {
                  paletteDrag.type = null;
                }}
                onClick={() =>
                  app.setTool(armed ? "select" : TOOL_FOR_FIELD[m.type])
                }
                className={cn(
                  "flex items-center gap-2 rounded-md border px-2 py-1.5 text-left text-xs transition-colors",
                  armed
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-foreground hover:bg-muted",
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {label}
                </button>
              </Tip>
            );
          })}
          <Tip label={t("forms.builder.radioGroup")} desc={t("forms.builder.radioGroupDescription")}>
            <button onClick={() => setRadioDialog(true)} className="col-span-2 flex items-center gap-2 rounded-md border border-dashed px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <Plus className="h-3.5 w-3.5 shrink-0" /> {t("forms.builder.radioGroupButton")}
            </button>
          </Tip>
        </div>
      </section>

      {/* Placement aids */}
      <section>
        <PanelHeading>{t("forms.builder.placement")}</PanelHeading>
        <div className="space-y-1.5 text-[11px]">
          <label className="flex items-center gap-1.5">
            <Checkbox checked={app.snapEnabled} onCheckedChange={app.setSnapEnabled} />
            {t("forms.builder.snap")}
          </label>
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5">
              <Checkbox checked={app.gridEnabled} onCheckedChange={app.setGridEnabled} />
              {t("forms.builder.grid")}
            </label>
            <Select
              className="h-6 w-20 px-1.5 text-[11px]"
              value={String(app.gridSize)}
              onChange={(e) => app.setGridSize(Number(e.target.value))}
              disabled={!app.gridEnabled}
            >
              {[6, 8, 12, 16, 24, 36].map((g) => (
                <option key={g} value={g}>
                  {g} pt
                </option>
              ))}
            </Select>
          </div>
        </div>
      </section>

      {/* Validation */}
      <section>
        <PanelHeading>
          {t("forms.builder.checks")}
          {issues.length > 0 && (
            <span
              className={cn(
                "ml-1.5 rounded-full px-1.5 py-px text-[10px] font-semibold",
                issues.some((i) => i.severity === "error")
                  ? "bg-destructive/15 text-destructive"
                  : "bg-amber-500/15 text-amber-600",
              )}
            >
              {issues.length}
            </span>
          )}
        </PanelHeading>
        {issues.length === 0 ? (
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            {t("forms.builder.noProblems")}
          </p>
        ) : (
          <ul className="space-y-1">
            {issues.map((iss, i) => (
              <li key={i}>
                <button
                  className="flex w-full items-start gap-1.5 rounded-md px-1.5 py-1 text-left text-[11px] leading-snug hover:bg-muted"
                  onClick={() => {
                    if (iss.page !== undefined) app.scrollToPage(iss.page);
                    if (iss.page !== undefined && iss.ids?.length) {
                      app.setSelected({ page: iss.page, id: iss.ids[0] });
                      if (iss.ids.length > 1) {
                        app.setMultiSelected({ page: iss.page, ids: iss.ids });
                      }
                    }
                  }}
                >
                  <AlertTriangle
                    className={cn(
                      "mt-px h-3.5 w-3.5 shrink-0",
                      iss.severity === "error" ? "text-destructive" : "text-amber-500",
                    )}
                  />
                  {iss.message}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <FieldOutline />
      <ExistingFields />

      {radioDialog && <RadioGroupDialog onClose={() => setRadioDialog(false)} />}
    </div>
  );
}

function PanelHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-1.5 flex items-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h3>
  );
}

/** New (unsaved) fields in tab order, grouped by page, with reorder/delete. */
function FieldOutline() {
  const app = useApp();
  const { t } = useTranslation();
  const fields = allFormFields(app.annotations);

  if (!fields.length) {
    return (
      <section>
        <PanelHeading>{t("forms.builder.fields")}</PanelHeading>
        <p className="text-[11px] text-muted-foreground">
          {t("forms.builder.noFields")}
        </p>
      </section>
    );
  }

  let lastPage = -1;
  return (
    <section>
      <PanelHeading>{t("forms.builder.fieldsTabOrder")}</PanelHeading>
      <ul>
        {fields.map(({ page, ann }, idx) => {
          const pageHeader = page !== lastPage;
          lastPage = page;
          const Icon = TYPE_ICON[ann.fieldType];
          const isSel =
            (app.selected?.page === page && app.selected.id === ann.id) ||
            (app.multiSelected?.page === page &&
              app.multiSelected.ids.includes(ann.id));
          const samePage = fields.filter((f) => f.page === page);
          const posOnPage = samePage.findIndex((f) => f.ann.id === ann.id);
          return (
            <li key={ann.id}>
              {pageHeader && (
                <div className="mt-1.5 px-1 pb-0.5 text-[10px] font-medium text-muted-foreground/70 first:mt-0">
                  {t("forms.builder.page", { page: page + 1 })}
                </div>
              )}
              <div
                className={cn(
                  "group flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px]",
                  isSel ? "bg-primary/10 text-foreground" : "hover:bg-muted",
                )}
              >
                <Tip
                  label={ann.fieldName}
                  desc={t("forms.builder.fieldTip", { position: idx + 1 })}
                >
                  <button
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    onClick={(e) => {
                      app.scrollToPage(page);
                      if (e.shiftKey) app.toggleMultiSelected(page, ann.id);
                      else app.setSelected({ page, id: ann.id });
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">
                      {ann.fieldName}
                      {ann.fieldType === "radio" && ann.optionValue && (
                        <span className="text-muted-foreground"> · {ann.optionValue}</span>
                      )}
                    </span>
                  </button>
                </Tip>
                <span className="hidden shrink-0 items-center group-hover:flex">
                  <IconBtn
                    title={t("forms.builder.earlier")}
                    disabled={posOnPage === 0}
                    onClick={() => app.reorderFormField(page, ann.id, -1)}
                  >
                    <ArrowUp className="h-3 w-3" />
                  </IconBtn>
                  <IconBtn
                    title={t("forms.builder.later")}
                    disabled={posOnPage === samePage.length - 1}
                    onClick={() => app.reorderFormField(page, ann.id, 1)}
                  >
                    <ArrowDown className="h-3 w-3" />
                  </IconBtn>
                  <IconBtn
                    title={t("forms.builder.deleteField")}
                    onClick={() => app.removeAnnotations(page, [ann.id])}
                    danger
                  >
                    <Trash2 className="h-3 w-3" />
                  </IconBtn>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function IconBtn({
  children,
  title,
  onClick,
  disabled,
  danger,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Tip label={title}>
      <button
        aria-label={title}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          "flex h-5 w-5 items-center justify-center rounded transition-colors disabled:opacity-30",
          danger
            ? "text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            : "text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground",
        )}
      >
        {children}
      </button>
    </Tip>
  );
}

interface ExistingWidget {
  key: string;
  name: string;
  page: number;
  rect: { x: number; y: number; w: number; h: number };
  spec: ExistingFieldSpec;
}

/** Fields already present in the document's AcroForm (from the loaded PDF). */
function ExistingFields() {
  const app = useApp();
  const { t } = useTranslation();
  const [widgets, setWidgets] = useState<ExistingWidget[]>([]);

  useEffect(() => {
    const pdf = app.pdf;
    if (!pdf) {
      setWidgets([]);
      return;
    }
    let alive = true;
    (async () => {
      const out: ExistingWidget[] = [];
      try {
        for (let p = 0; p < pdf.numPages; p++) {
          const page = await pdf.getPage(p + 1);
          const annots = await page.getAnnotations();
          const vp = page.getViewport({ scale: 1 });
          for (const a of annots as any[]) {
            if (a.subtype !== "Widget" || !a.fieldName || a.hidden) continue;
            const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect);
            const rect = {
              x: Math.min(x1, x2),
              y: Math.min(y1, y2),
              w: Math.abs(x2 - x1),
              h: Math.abs(y2 - y1),
            };
            out.push({
              // Must match Viewer's fieldOpKey so pending edits line up.
              key: `${a.fieldName}|${p}|${Math.round(rect.x)},${Math.round(rect.y)}`,
              name: a.fieldName as string,
              page: p,
              rect,
              spec: {
                fieldType: a.fieldType,
                checkBox: !!a.checkBox,
                radioButton: !!a.radioButton,
                combo: !!a.combo,
                multiSelect: !!a.multiSelect,
                comb: !!a.comb,
                multiLine: !!a.multiLine,
                maxLen: a.maxLen || undefined,
                readOnly: !!a.readOnly,
                fieldValue: a.fieldValue,
                options: (a.options ?? []).map((o: any) =>
                  String(o.exportValue ?? o.displayValue ?? ""),
                ),
              },
            });
          }
        }
      } catch {
        /* no form */
      }
      if (alive) setWidgets(out);
    })();
    return () => {
      alive = false;
    };
  }, [app.pdf, app.docVersion]);

  // "Promote": turn an existing field into an editable placeholder (deleted on
  // save + recreated), then select it so the full properties panel opens.
  const promote = (w: ExistingWidget) => {
    const ann = existingFieldToFormField(app.annotations, w.name, w.rect, w.spec);
    if (!ann) {
      toast.error(t("forms.builder.cantConvert"));
      return;
    }
    app.upsertFieldOp(
      { key: w.key, fieldName: w.name, pageIndex: w.page, origRect: w.rect },
      { deleted: true },
    );
    app.addAnnotation(w.page, ann);
    app.setSelectedField(null);
    app.setSelected({ page: w.page, id: ann.id });
    app.scrollToPage(w.page);
  };

  if (!widgets.length) return null;

  return (
    <section>
      <PanelHeading>{t("forms.builder.existingFields")}</PanelHeading>
      <ul>
        {widgets.map((w) => {
          const op = app.fieldOps[w.key];
          const isSel = app.selectedField?.key === w.key;
          return (
            <li key={w.key}>
              <div
                className={cn(
                  "group flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px]",
                  isSel ? "bg-primary/10" : "hover:bg-muted",
                  op?.deleted && "opacity-45",
                )}
              >
                <Tip label={op?.newName ?? w.name} desc={t("forms.builder.page", { page: w.page + 1 })}>
                  <button
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    onClick={() => {
                      app.scrollToPage(w.page);
                      app.setSelected(null);
                      app.setSelectedField({
                        key: w.key,
                        fieldName: w.name,
                        pageIndex: w.page,
                        origRect: w.rect,
                      });
                    }}
                  >
                    <TextCursorInput className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className={cn("truncate", op?.deleted && "line-through")}>
                      {op?.newName ?? w.name}
                    </span>
                    <span className="ml-auto shrink-0 pl-1 text-[10px] text-muted-foreground/70">
                      {t("forms.builder.pageShort", { page: w.page + 1 })}
                    </span>
                  </button>
                </Tip>
                <span className="hidden shrink-0 group-hover:flex">
                  {!op?.deleted && !w.spec.radioButton && (
                    <IconBtn title={t("forms.builder.editExisting")} onClick={() => promote(w)}>
                      <Pencil className="h-3 w-3" />
                    </IconBtn>
                  )}
                  {op?.deleted ? (
                    <IconBtn
                      title={t("forms.builder.restoreField")}
                      onClick={() =>
                        app.upsertFieldOp(
                          {
                            key: w.key,
                            fieldName: w.name,
                            pageIndex: w.page,
                            origRect: w.rect,
                          },
                          { deleted: undefined },
                        )
                      }
                    >
                      <Plus className="h-3 w-3" />
                    </IconBtn>
                  ) : (
                    <IconBtn
                      title={t("forms.builder.deleteField")}
                      danger
                      onClick={() =>
                        app.upsertFieldOp(
                          {
                            key: w.key,
                            fieldName: w.name,
                            pageIndex: w.page,
                            origRect: w.rect,
                          },
                          { deleted: true },
                        )
                      }
                    >
                      <Trash2 className="h-3 w-3" />
                    </IconBtn>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Create a labeled radio group in one go (N options, stacked or in a row). */
function RadioGroupDialog({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const { t } = useTranslation();
  const [name, setName] = useState(() => nextFieldName(app.annotations, "radio"));
  const [optionsText, setOptionsText] = useState("Option 1\nOption 2\nOption 3");
  const [layout, setLayout] = useState<"vertical" | "horizontal">("vertical");
  const [withLabels, setWithLabels] = useState(true);

  const create = () => {
    const labels = optionsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!labels.length) return;
    const page = app.currentPage;
    const anns: Annotation[] = [];
    const seen = new Set<string>();
    const size = 14;
    const gap = layout === "vertical" ? 26 : 110;
    labels.forEach((label, i) => {
      let value = label;
      let n = 2;
      while (seen.has(value)) value = `${label}_${n++}`;
      seen.add(value);
      const x = 72 + (layout === "horizontal" ? i * gap : 0);
      const y = 96 + (layout === "vertical" ? i * gap : 0);
      const groupId = withLabels ? uid() : undefined;
      const radio: FormFieldAnnotation = {
        id: uid(),
        kind: "formfield",
        fieldType: "radio",
        fieldName: name.trim() || "choice",
        optionValue: value,
        x,
        y,
        w: size,
        h: size,
        groupId,
      };
      anns.push(radio);
      if (withLabels) {
        const text: TextAnnotation = {
          id: uid(),
          kind: "text",
          groupId,
          x: x + size + 7,
          y: y + size / 2 - 7,
          w: Math.max(60, label.length * 6.5),
          h: 15,
          text: label,
          fontSize: 11,
          color: "#111827",
        };
        anns.push(text);
      }
    });
    app.addAnnotations(page, anns);
    const radioIds = anns
      .filter((a) => a.kind === "formfield")
      .map((a) => a.id);
    app.setSelected({ page, id: radioIds[0] });
    if (radioIds.length > 1) app.setMultiSelected({ page, ids: radioIds });
    app.scrollToPage(page);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs space-y-3 rounded-xl border bg-card p-4 shadow-shell"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{t("forms.radioDialog.title")}</h2>
          <Button variant="ghost" size="icon" className="-mr-1 h-7 w-7" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-0.5">
          <div className="text-[10px] font-medium text-muted-foreground">{t("forms.radioDialog.groupName")}</div>
          <Input
            className="h-7 px-2 text-xs"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="space-y-0.5">
          <div className="text-[10px] font-medium text-muted-foreground">
            {t("forms.radioDialog.options")}
          </div>
          <Textarea
            className="min-h-20 px-2 py-1 text-xs"
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
          />
        </div>

        <div className="flex items-center justify-between text-[11px]">
          <label className="flex items-center gap-1.5">
            <Checkbox checked={withLabels} onCheckedChange={setWithLabels} />
            {t("forms.radioDialog.addLabels")}
          </label>
          <Select
            className="h-6 w-24 px-1.5 text-[11px]"
            value={layout}
            onChange={(e) => setLayout(e.target.value as "vertical" | "horizontal")}
          >
            <option value="vertical">{t("forms.radioDialog.stacked")}</option>
            <option value="horizontal">{t("forms.radioDialog.inARow")}</option>
          </Select>
        </div>

        <p className="text-[10px] leading-snug text-muted-foreground">
          {t("forms.radioDialog.placedOn", { page: app.currentPage + 1 })}
        </p>

        <Button size="sm" className="h-7 w-full text-xs" onClick={create}>
          {t("forms.radioDialog.create", {
            count: optionsText.split("\n").filter((s) => s.trim()).length,
          })}
        </Button>
      </div>
    </div>
  );
}
