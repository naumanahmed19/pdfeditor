import { useRef, useState } from "react";
import { Download, ImagePlus, Plus, Trash2, Upload } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { toast } from "sonner";
import { useApp } from "../../../store";
import i18n, { Trans, useTranslation } from "../../../i18n";
import {
  MAX_DETAILS,
  MAX_LETTERHEAD_BYTES,
  MAX_LOGO_BYTES,
  dataUrlToBytes,
  isBrandKitEmpty,
  isSupportedLetterhead,
  isSupportedLogo,
  parseBrandKitFile,
  serializeBrandKit,
  setBrandKit,
  updateBrandKit,
  useBrandKit,
  type BrandDetail,
  type BrandFont,
  type BrandKit,
} from "../../../lib/brandKit";
import { A4, formatDate } from "../../../lib/branding/draw";
import {
  applyLetterhead,
  LETTERHEAD_LAYOUTS,
  type LetterheadLayout,
} from "../../../lib/branding/letterhead";
import { applyDocumentProperties } from "../../../lib/branding/properties";
import {
  buildForm,
  buildInvoice,
  buildLetter,
  formatMoney,
  invoiceTotals,
  type InvoiceItem,
  type PaperSize,
} from "../../../lib/branding/templates";
import { downloadBlob, formatBytes } from "../../../lib/utils";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { ColorSwatch } from "../../ui/color-swatch";
import { Input } from "../../ui/input";
import { ProBadge } from "../../ui/pro-badge";
import { Textarea } from "../../ui/textarea";
import {
  ApplyButton,
  Card,
  Choice,
  Field,
  LivePreview,
  PageNav,
  PanelLayout,
  inputClass,
  type PanelProps,
} from "./parts";

function readFile(file: File, as: "dataUrl" | "text"): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error(i18n.t("branding.kit.couldNotRead")));
    if (as === "dataUrl") reader.readAsDataURL(file);
    else reader.readAsText(file);
  });
}

function save(patch: Partial<BrandKit>) {
  if (!updateBrandKit(patch)) toast.error(i18n.t("branding.kit.couldNotSave"));
}

const FONTS: ReadonlyArray<{ id: BrandFont; label: string; hint: string }> = [
  { id: "sans", label: "Sans-serif", hint: "Helvetica: clean and modern" },
  { id: "serif", label: "Serif", hint: "Times: traditional and formal" },
];

async function blankPage(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage(A4);
  return doc.save();
}

// ---------------------------------------------------------------------------

export function BrandKitPanel({ active, pro }: PanelProps) {
  const { t } = useTranslation();
  const kit = useBrandKit();
  const logoInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const letterheadInput = useRef<HTMLInputElement>(null);
  // A firm that only uploaded its own letterhead should see that, not an error.
  const previewLayout = kit.ownLetterheadDataUrl && isBrandKitEmpty(kit) ? "own" : "classic";

  const chooseLogo = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      toast.error(t("branding.kit.logoTooLarge", { size: formatBytes(MAX_LOGO_BYTES) }));
      return;
    }
    const dataUrl = await readFile(file, "dataUrl");
    if (!isSupportedLogo(dataUrl)) {
      toast.error(t("branding.kit.logoType"));
      return;
    }
    save({ logoDataUrl: dataUrl });
  };

  const chooseLetterhead = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_LETTERHEAD_BYTES) {
      toast.error(t("branding.kit.letterheadTooLarge", { size: formatBytes(MAX_LETTERHEAD_BYTES) }));
      return;
    }
    const dataUrl = await readFile(file, "dataUrl");
    if (!isSupportedLetterhead(dataUrl)) {
      toast.error(t("branding.kit.letterheadType"));
      return;
    }
    if (dataUrl.startsWith("data:application/pdf")) {
      try {
        await PDFDocument.load(dataUrlToBytes(dataUrl));
      } catch {
        toast.error(t("branding.kit.letterheadUnreadable"));
        return;
      }
    }
    save({ ownLetterheadDataUrl: dataUrl });
  };

  const setDetail = (index: number, patch: Partial<BrandDetail>) =>
    save({ details: kit.details.map((d, i) => (i === index ? { ...d, ...patch } : d)) });

  const importKit = async (file: File | undefined) => {
    if (!file) return;
    try {
      const imported = parseBrandKitFile(await readFile(file, "text"));
      if (!setBrandKit(imported)) toast.error(t("branding.kit.couldNotSave"));
      else toast.success(t("branding.kit.imported"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("branding.kit.couldNotImport"));
    }
  };

  const exportKit = () => {
    const name = kit.firmName.trim().replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brand";
    downloadBlob(
      new Blob([serializeBrandKit(kit)], { type: "application/json" }),
      `${name}.pickpdf-brand.json`,
    );
  };

  return (
    <PanelLayout
      preview={
        <LivePreview
          testId="brand-kit-preview"
          active={active}
          deps={[kit]}
          build={async () => applyLetterhead(await blankPage(), { kit, layout: previewLayout })}
        />
      }
    >
      <Card
        title={t("branding.kit.firm.title")}
        hint={t("branding.kit.firm.hint")}
      >
        <Field label={t("branding.common.firmName")}>
          <Input
            value={kit.firmName}
            onChange={(e) => save({ firmName: e.target.value })}
            placeholder="Hartley & Rowe LLP"
            className={inputClass}
          />
        </Field>
        <Field label={t("branding.kit.firm.tagline")}>
          <Input
            value={kit.tagline}
            onChange={(e) => save({ tagline: e.target.value })}
            placeholder="Solicitors & Notaries"
            className={inputClass}
          />
        </Field>
        <Field label={t("branding.kit.firm.contactLine")}>
          <Input
            value={kit.contactLine}
            onChange={(e) => save({ contactLine: e.target.value })}
            placeholder="12 King Street, Leeds · 0113 496 0000 · hartleyrowe.example"
            className={inputClass}
          />
        </Field>
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t("branding.kit.firm.accentColor")}>
            <ColorSwatch
              value={kit.accentColor}
              onChange={(accentColor) => save({ accentColor })}
              title={t("branding.kit.firm.accentColor")}
            />
          </Field>
          <Field label={t("branding.kit.firm.typeface")}>
            <Choice
              label={t("branding.kit.firm.typeface")}
              value={kit.font}
              onChange={(font) => save({ font })}
              options={FONTS.map((f) => ({
                id: f.id,
                label: t(`branding.kit.fonts.${f.id}.label`, { defaultValue: f.label }),
                hint: t(`branding.kit.fonts.${f.id}.hint`, { defaultValue: f.hint }),
              }))}
            />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          {kit.logoDataUrl && (
            <img
              src={kit.logoDataUrl}
              alt={t("branding.kit.firm.logoAlt")}
              className="h-8 max-w-28 rounded border bg-white object-contain p-0.5"
            />
          )}
          <input
            ref={logoInput}
            type="file"
            accept="image/png,image/jpeg"
            aria-label={t("branding.kit.firm.logoFile")}
            className="hidden"
            onChange={(e) => {
              void chooseLogo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="outline" className="gap-2" onClick={() => logoInput.current?.click()}>
            <ImagePlus className="h-4 w-4" />
            {kit.logoDataUrl ? t("branding.kit.firm.replaceLogo") : t("branding.kit.firm.addLogo")}
          </Button>
          {kit.logoDataUrl && (
            <Button size="sm" variant="outline" className="gap-2" onClick={() => save({ logoDataUrl: null })}>
              <Trash2 className="h-4 w-4" /> {t("branding.common.remove")}
            </Button>
          )}
          <span className="text-[11px] text-muted-foreground">{t("branding.kit.firm.logoFormats")}</span>
        </div>
      </Card>

      <Card
        title={t("branding.kit.details.title")}
        hint={t("branding.kit.details.hint")}
      >
        {kit.details.map((detail, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              value={detail.label}
              onChange={(e) => setDetail(index, { label: e.target.value })}
              placeholder="VAT no."
              aria-label={t("branding.kit.details.label", { n: index + 1 })}
              className={`${inputClass} w-28 shrink-0`}
            />
            <Input
              value={detail.value}
              onChange={(e) => setDetail(index, { value: e.target.value })}
              placeholder="GB 123 4567 89"
              aria-label={t("branding.kit.details.value", { n: index + 1 })}
              className={inputClass}
            />
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 shrink-0"
              aria-label={t("branding.kit.details.remove", { n: index + 1 })}
              onClick={() => save({ details: kit.details.filter((_, i) => i !== index) })}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button
          size="sm"
          variant="outline"
          className="gap-2 self-start"
          disabled={kit.details.length >= MAX_DETAILS}
          onClick={() => save({ details: [...kit.details, { label: "", value: "" }] })}
        >
          <Plus className="h-4 w-4" /> {t("branding.kit.details.add")}
        </Button>
      </Card>

      <Card
        title={t("branding.kit.ownLetterhead.title")}
        hint={t("branding.kit.ownLetterhead.hint")}
      >
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={letterheadInput}
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            aria-label={t("branding.kit.ownLetterhead.file")}
            className="hidden"
            onChange={(e) => {
              void chooseLetterhead(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button
            size="sm"
            variant="outline"
            className="gap-2"
            onClick={() => letterheadInput.current?.click()}
          >
            <Upload className="h-4 w-4" />
            {kit.ownLetterheadDataUrl
              ? t("branding.kit.ownLetterhead.replace")
              : t("branding.kit.ownLetterhead.upload")}
          </Button>
          {kit.ownLetterheadDataUrl && (
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => save({ ownLetterheadDataUrl: null })}
            >
              <Trash2 className="h-4 w-4" /> {t("branding.common.remove")}
            </Button>
          )}
          <span className="text-[11px] text-muted-foreground">
            {kit.ownLetterheadDataUrl
              ? t("branding.kit.ownLetterhead.added")
              : t("branding.kit.ownLetterhead.formats")}
          </span>
        </div>
        {kit.ownLetterheadDataUrl && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("branding.kit.ownLetterhead.headerHeight")}>
              <Input
                type="number"
                min={0}
                max={400}
                value={kit.ownLetterheadTop}
                onChange={(e) => save({ ownLetterheadTop: Number(e.target.value) || 0 })}
                className={inputClass}
              />
            </Field>
            <Field label={t("branding.kit.ownLetterhead.footerHeight")}>
              <Input
                type="number"
                min={0}
                max={400}
                value={kit.ownLetterheadBottom}
                onChange={(e) => save({ ownLetterheadBottom: Number(e.target.value) || 0 })}
                className={inputClass}
              />
            </Field>
            <p className="col-span-2 text-xs text-muted-foreground">
              {t("branding.kit.ownLetterhead.heightsHelp")}
            </p>
          </div>
        )}
      </Card>

      <Card title={t("branding.kit.signatory.title")} hint={t("branding.kit.signatory.hint")}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("branding.common.name")}>
            <Input
              value={kit.signerName}
              onChange={(e) => save({ signerName: e.target.value })}
              placeholder="Jordan Avery"
              className={inputClass}
            />
          </Field>
          <Field label={t("branding.common.title")}>
            <Input
              value={kit.signerTitle}
              onChange={(e) => save({ signerTitle: e.target.value })}
              placeholder="Partner"
              className={inputClass}
            />
          </Field>
        </div>
      </Card>

      <Card title={t("branding.kit.app.title")} hint={t("branding.kit.app.hint")}>
        <label className="flex cursor-pointer items-start gap-2 text-xs text-foreground">
          <Checkbox
            className="mt-0.5"
            checked={kit.whiteLabel}
            disabled={!pro}
            onCheckedChange={(v: boolean) => save({ whiteLabel: v })}
          />
          <span>
            <span className="flex items-center gap-1.5">
              {t("branding.kit.app.whiteLabel")} {!pro && <ProBadge />}
            </span>
            <span className="block pt-0.5 text-muted-foreground">
              {t("branding.kit.app.whiteLabelHint")}
            </span>
          </span>
        </label>
      </Card>

      <Card
        title={t("branding.kit.share.title")}
        hint={t("branding.kit.share.hint")}
      >
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="gap-2" onClick={exportKit}>
            <Download className="h-4 w-4" /> {t("branding.kit.share.export")}
          </Button>
          <input
            ref={importInput}
            type="file"
            accept="application/json,.json"
            aria-label={t("branding.kit.share.file")}
            className="hidden"
            onChange={(e) => {
              void importKit(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="outline" className="gap-2" onClick={() => importInput.current?.click()}>
            <Upload className="h-4 w-4" /> {t("branding.kit.share.import")}
          </Button>
        </div>
      </Card>
    </PanelLayout>
  );
}

// ---------------------------------------------------------------------------

type TemplateId = "letter" | "invoice" | "form";
const TEMPLATES: ReadonlyArray<{ id: TemplateId; label: string; hint: string }> = [
  { id: "letter", label: "Letter", hint: "A letter on your letterhead, signed off by your signatory" },
  { id: "invoice", label: "Invoice", hint: "Itemised invoice with tax and totals" },
  { id: "form", label: "Fillable form", hint: "A client form people can type into" },
];
const PAPERS: ReadonlyArray<{ id: PaperSize; label: string }> = [
  { id: "a4", label: "A4" },
  { id: "letter", label: "US Letter" },
];
const DEFAULT_FORM_FIELDS = [
  "# Your details",
  "Full name",
  "Date of birth",
  "Address+",
  "Phone",
  "Email",
  "# Your matter",
  "Reference",
  "How can we help?+",
  "[ ] I confirm the information above is accurate",
  "[ ] I agree to be contacted by email",
  "Signature",
  "Date",
].join("\n");

const areaClass = "min-h-20 px-2 py-1.5 text-xs";

export function TemplatesPanel({ active, pro, createDocument }: PanelProps) {
  const { t } = useTranslation();
  const kit = useBrandKit();
  const [template, setTemplate] = useState<TemplateId>("letter");
  const [layout, setLayout] = useState<LetterheadLayout>("classic");
  const [paper, setPaper] = useState<PaperSize>("a4");
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const today = useState(() => formatDate())[0];

  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [closing, setClosing] = useState("Yours sincerely,");

  const [number, setNumber] = useState("INV-0001");
  const [dueDate, setDueDate] = useState("");
  const [client, setClient] = useState("");
  const [currency, setCurrency] = useState("$");
  const [taxLabel, setTaxLabel] = useState("Tax");
  const [taxRate, setTaxRate] = useState(0);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<InvoiceItem[]>([{ description: "", quantity: 1, rate: 0 }]);

  const [formTitle, setFormTitle] = useState("Client intake form");
  const [intro, setIntro] = useState("Please complete every section. Your details are kept confidential.");
  const [fields, setFields] = useState(DEFAULT_FORM_FIELDS);

  const base = { kit, layout, paper };
  const build = (): Promise<Uint8Array> => {
    if (template === "letter") {
      return buildLetter({ ...base, date: today, recipient, subject, body, closing });
    }
    if (template === "invoice") {
      return buildInvoice({
        ...base,
        number,
        date: today,
        dueDate,
        client,
        currency,
        items,
        taxLabel,
        taxRate,
        notes,
      });
    }
    return buildForm({ ...base, title: formTitle, intro, fields });
  };
  const fileName =
    template === "letter"
      ? `${subject.trim() || "Letter"}.pdf`
      : template === "invoice"
        ? `Invoice ${number.trim()}.pdf`
        : `${formTitle.trim() || "Form"}.pdf`;
  const totals = invoiceTotals(items.filter((i) => i.description.trim()), taxRate);
  const setItem = (index: number, patch: Partial<InvoiceItem>) =>
    setItems((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const shownPage = Math.min(page, pageCount - 1);

  return (
    <PanelLayout
      preview={
        <LivePreview
          testId="template-preview"
          active={active}
          build={build}
          page={shownPage}
          onPageCount={setPageCount}
          deps={[
            kit, template, layout, paper, recipient, subject, body, closing, number, dueDate,
            client, currency, taxLabel, taxRate, notes, items, formTitle, intro, fields,
          ]}
          footer={<PageNav page={shownPage} count={pageCount} onChange={setPage} />}
        />
      }
    >
      <Card title={t("branding.templates.title")} hint={t("branding.templates.hint")}>
        <Choice
          label={t("branding.templates.template")}
          value={template}
          onChange={(next) => {
            setTemplate(next);
            setPage(0);
          }}
          options={TEMPLATES.map((tpl) => ({
            id: tpl.id,
            label: t(`branding.templates.kinds.${tpl.id}.label`, { defaultValue: tpl.label }),
            hint: t(`branding.templates.kinds.${tpl.id}.hint`, { defaultValue: tpl.hint }),
          }))}
        />
        <div className="flex flex-wrap gap-4">
          <Field label={t("branding.templates.letterhead")}>
            <Choice
              label={t("branding.templates.letterhead")}
              value={layout}
              onChange={setLayout}
              options={LETTERHEAD_LAYOUTS.map((l) => ({
                id: l.id,
                label: t(`branding.letterheadLayouts.${l.id}.label`, { defaultValue: l.label }),
                hint: t(`branding.letterheadLayouts.${l.id}.hint`, { defaultValue: l.hint }),
              }))}
            />
          </Field>
          <Field label={t("branding.templates.paper")}>
            <Choice
              label={t("branding.templates.paper")}
              value={paper}
              onChange={setPaper}
              options={PAPERS.map((p) => ({
                id: p.id,
                label: t(`branding.templates.papers.${p.id}`, { defaultValue: p.label }),
              }))}
            />
          </Field>
        </div>
      </Card>

      {template === "letter" && (
        <Card title={t("branding.templates.letter.title")}>
          <Field label={t("branding.templates.letter.recipient")}>
            <Textarea value={recipient} onChange={(e) => setRecipient(e.target.value)} className={areaClass} />
          </Field>
          <Field label={t("branding.common.subject")}>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
          </Field>
          <Field label={t("branding.templates.letter.body")}>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className={`${areaClass} min-h-40`}
            />
          </Field>
          <Field label={t("branding.common.closing")}>
            <Input value={closing} onChange={(e) => setClosing(e.target.value)} className={inputClass} />
          </Field>
        </Card>
      )}

      {template === "invoice" && (
        <Card title={t("branding.templates.invoice.title")}>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("branding.templates.invoice.number")}>
              <Input value={number} onChange={(e) => setNumber(e.target.value)} className={inputClass} />
            </Field>
            <Field label={t("branding.templates.invoice.dueDate")}>
              <Input
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                placeholder="30 days from invoice"
                className={inputClass}
              />
            </Field>
          </div>
          <Field label={t("branding.templates.invoice.billTo")}>
            <Textarea value={client} onChange={(e) => setClient(e.target.value)} className={areaClass} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-[1fr_4rem_5.5rem_2rem] gap-1.5 text-[11px] text-muted-foreground">
              <span>{t("branding.templates.invoice.description")}</span>
              <span>{t("branding.templates.invoice.qty")}</span>
              <span>{t("branding.templates.invoice.rate")}</span>
              <span />
            </div>
            {items.map((item, index) => (
              <div key={index} className="grid grid-cols-[1fr_4rem_5.5rem_2rem] gap-1.5">
                <Input
                  aria-label={t("branding.templates.invoice.lineDescription", { n: index + 1 })}
                  value={item.description}
                  onChange={(e) => setItem(index, { description: e.target.value })}
                  className={inputClass}
                />
                <Input
                  aria-label={t("branding.templates.invoice.lineQuantity", { n: index + 1 })}
                  type="number"
                  min={0}
                  step="any"
                  value={item.quantity}
                  onChange={(e) => setItem(index, { quantity: Number(e.target.value) || 0 })}
                  className={inputClass}
                />
                <Input
                  aria-label={t("branding.templates.invoice.lineRate", { n: index + 1 })}
                  type="number"
                  min={0}
                  step="any"
                  value={item.rate}
                  onChange={(e) => setItem(index, { rate: Number(e.target.value) || 0 })}
                  className={inputClass}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t("branding.templates.invoice.removeLine", { n: index + 1 })}
                  disabled={items.length === 1}
                  onClick={() => setItems((rows) => rows.filter((_, i) => i !== index))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button
              size="sm"
              variant="outline"
              className="w-fit gap-2"
              onClick={() => setItems((rows) => [...rows, { description: "", quantity: 1, rate: 0 }])}
            >
              <Plus className="h-4 w-4" /> {t("branding.templates.invoice.addLine")}
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("branding.templates.invoice.currency")}>
              <Input value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass} />
            </Field>
            <Field label={t("branding.templates.invoice.taxName")}>
              <Input value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} className={inputClass} />
            </Field>
            <Field label={t("branding.templates.invoice.taxRate")}>
              <Input
                type="number"
                min={0}
                step="any"
                value={taxRate}
                onChange={(e) => setTaxRate(Math.max(0, Number(e.target.value) || 0))}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label={t("branding.templates.invoice.notes")}>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className={areaClass} />
          </Field>
          <p className="text-xs text-muted-foreground" data-testid="invoice-total">
            {t("branding.templates.invoice.totalDue")}{" "}
            <b className="text-foreground">{formatMoney(totals.total, currency)}</b>
          </p>
        </Card>
      )}

      {template === "form" && (
        <Card title={t("branding.templates.form.title")}>
          <Field label={t("branding.common.title")}>
            <Input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} className={inputClass} />
          </Field>
          <Field label={t("branding.templates.form.introduction")}>
            <Textarea value={intro} onChange={(e) => setIntro(e.target.value)} className={areaClass} />
          </Field>
          <Field label={t("branding.templates.form.fields")}>
            <Textarea
              value={fields}
              onChange={(e) => setFields(e.target.value)}
              className={`${areaClass} min-h-48 font-mono`}
            />
          </Field>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            <Trans i18nKey="branding.templates.form.help" components={{ code: <code /> }} />
          </p>
        </Card>
      )}

      <ApplyButton pro={pro} label={t("branding.templates.create")} onClick={() => createDocument(build, fileName)} />
    </PanelLayout>
  );
}

// ---------------------------------------------------------------------------

export function PropertiesPanel({ pro, applyToDocument }: PanelProps) {
  const { t } = useTranslation();
  const kit = useBrandKit();
  const app = useApp();
  const [author, setAuthor] = useState<string | null>(null);
  const [company, setCompany] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [keywords, setKeywords] = useState("");
  // Until edited here, both follow the brand kit.
  const authorValue = author ?? (kit.signerName.trim() || kit.firmName);
  const companyValue = company ?? kit.firmName;
  const hasDocument = Boolean(app.pdf && app.docBytes);

  return (
    <div className="flex max-w-xl flex-col gap-3">
      <Card
        title={t("branding.properties.title")}
        hint={t("branding.properties.hint")}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("branding.properties.author")}>
            <Input value={authorValue} onChange={(e) => setAuthor(e.target.value)} className={inputClass} />
          </Field>
          <Field label={t("branding.properties.company")}>
            <Input value={companyValue} onChange={(e) => setCompany(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label={t("branding.common.title")}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("branding.common.subject")}>
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("branding.properties.keywords")}>
          <Input value={keywords} onChange={(e) => setKeywords(e.target.value)} className={inputClass} />
        </Field>
        <label className="flex cursor-pointer items-start gap-2 border-t pt-3 text-xs text-foreground">
          <Checkbox
            className="mt-0.5"
            checked={kit.stampProperties}
            onCheckedChange={(v: boolean) => save({ stampProperties: v })}
          />
          <span>
            {t("branding.properties.auto")}
            <span className="block pt-0.5 text-muted-foreground">
              {t("branding.properties.autoHint")}
            </span>
          </span>
        </label>
      </Card>
      <div>
        <ApplyButton
          pro={pro}
          label={t("branding.properties.apply")}
          disabled={!hasDocument}
          onClick={() =>
            applyToDocument(
              (bytes) =>
                applyDocumentProperties(bytes, {
                  author: authorValue,
                  company: companyValue,
                  title,
                  subject,
                  keywords,
                }),
              t("branding.properties.updated"),
            )
          }
        />
      </div>
    </div>
  );
}
