import { useRef, useState } from "react";
import { Download, ImagePlus, Plus, Trash2, Upload } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { toast } from "sonner";
import { useApp } from "../../../store";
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
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    if (as === "dataUrl") reader.readAsDataURL(file);
    else reader.readAsText(file);
  });
}

function save(patch: Partial<BrandKit>) {
  if (!updateBrandKit(patch)) toast.error("Could not save the brand kit on this device");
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
  const kit = useBrandKit();
  const logoInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const letterheadInput = useRef<HTMLInputElement>(null);
  // A firm that only uploaded its own letterhead should see that, not an error.
  const previewLayout = kit.ownLetterheadDataUrl && isBrandKitEmpty(kit) ? "own" : "classic";

  const chooseLogo = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      toast.error(`Use a logo under ${formatBytes(MAX_LOGO_BYTES)}`);
      return;
    }
    const dataUrl = await readFile(file, "dataUrl");
    if (!isSupportedLogo(dataUrl)) {
      toast.error("Use a PNG or JPEG logo");
      return;
    }
    save({ logoDataUrl: dataUrl });
  };

  const chooseLetterhead = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_LETTERHEAD_BYTES) {
      toast.error(`Use a letterhead file under ${formatBytes(MAX_LETTERHEAD_BYTES)}`);
      return;
    }
    const dataUrl = await readFile(file, "dataUrl");
    if (!isSupportedLetterhead(dataUrl)) {
      toast.error("Use a PDF, PNG or JPEG letterhead");
      return;
    }
    if (dataUrl.startsWith("data:application/pdf")) {
      try {
        await PDFDocument.load(dataUrlToBytes(dataUrl));
      } catch {
        toast.error("This PDF could not be read. If it has a password, remove it first.");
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
      if (!setBrandKit(imported)) toast.error("Could not save the brand kit on this device");
      else toast.success("Brand kit imported");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not import the brand kit");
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
        title="Your firm"
        hint="Set this once. Every branding tool uses it, and it stays on this device."
      >
        <Field label="Firm name">
          <Input
            value={kit.firmName}
            onChange={(e) => save({ firmName: e.target.value })}
            placeholder="Hartley & Rowe LLP"
            className={inputClass}
          />
        </Field>
        <Field label="Tagline">
          <Input
            value={kit.tagline}
            onChange={(e) => save({ tagline: e.target.value })}
            placeholder="Solicitors & Notaries"
            className={inputClass}
          />
        </Field>
        <Field label="Contact line (page footers)">
          <Input
            value={kit.contactLine}
            onChange={(e) => save({ contactLine: e.target.value })}
            placeholder="12 King Street, Leeds · 0113 496 0000 · hartleyrowe.example"
            className={inputClass}
          />
        </Field>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Accent color">
            <ColorSwatch
              value={kit.accentColor}
              onChange={(accentColor) => save({ accentColor })}
              title="Accent color"
            />
          </Field>
          <Field label="Typeface">
            <Choice label="Typeface" value={kit.font} onChange={(font) => save({ font })} options={FONTS} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          {kit.logoDataUrl && (
            <img
              src={kit.logoDataUrl}
              alt="Logo"
              className="h-8 max-w-28 rounded border bg-white object-contain p-0.5"
            />
          )}
          <input
            ref={logoInput}
            type="file"
            accept="image/png,image/jpeg"
            aria-label="Logo file"
            className="hidden"
            onChange={(e) => {
              void chooseLogo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="outline" className="gap-2" onClick={() => logoInput.current?.click()}>
            <ImagePlus className="h-4 w-4" />
            {kit.logoDataUrl ? "Replace logo" : "Add logo"}
          </Button>
          {kit.logoDataUrl && (
            <Button size="sm" variant="outline" className="gap-2" onClick={() => save({ logoDataUrl: null })}>
              <Trash2 className="h-4 w-4" /> Remove
            </Button>
          )}
          <span className="text-[11px] text-muted-foreground">PNG or JPEG</span>
        </div>
      </Card>

      <Card
        title="Registration details"
        hint="Company number, VAT number, regulator. Printed as a small line at the foot of your letterhead."
      >
        {kit.details.map((detail, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              value={detail.label}
              onChange={(e) => setDetail(index, { label: e.target.value })}
              placeholder="VAT no."
              aria-label={`Detail ${index + 1} label`}
              className={`${inputClass} w-28 shrink-0`}
            />
            <Input
              value={detail.value}
              onChange={(e) => setDetail(index, { value: e.target.value })}
              placeholder="GB 123 4567 89"
              aria-label={`Detail ${index + 1} value`}
              className={inputClass}
            />
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 shrink-0"
              aria-label={`Remove detail ${index + 1}`}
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
          <Plus className="h-4 w-4" /> Add detail
        </Button>
      </Card>

      <Card
        title="Your own letterhead"
        hint={
          'Already have a letterhead from your designer? Upload it and pick "Your own" as the layout in Letterhead and Templates. It is placed behind the page, exactly as designed.'
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={letterheadInput}
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            aria-label="Letterhead file"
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
            {kit.ownLetterheadDataUrl ? "Replace letterhead" : "Upload letterhead"}
          </Button>
          {kit.ownLetterheadDataUrl && (
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => save({ ownLetterheadDataUrl: null })}
            >
              <Trash2 className="h-4 w-4" /> Remove
            </Button>
          )}
          <span className="text-[11px] text-muted-foreground">
            {kit.ownLetterheadDataUrl ? "Letterhead added" : "PDF (first page), PNG or JPEG"}
          </span>
        </div>
        {kit.ownLetterheadDataUrl && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Header height (pt)">
              <Input
                type="number"
                min={0}
                max={400}
                value={kit.ownLetterheadTop}
                onChange={(e) => save({ ownLetterheadTop: Number(e.target.value) || 0 })}
                className={inputClass}
              />
            </Field>
            <Field label="Footer height (pt)">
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
              How much of the page your design uses at the top and bottom. Templates and "Make room
              for it" keep text out of these areas. 72 pt is one inch.
            </p>
          </div>
        )}
      </Card>

      <Card title="Default signatory" hint="Used for signature blocks and letters.">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name">
            <Input
              value={kit.signerName}
              onChange={(e) => save({ signerName: e.target.value })}
              placeholder="Jordan Avery"
              className={inputClass}
            />
          </Field>
          <Field label="Title">
            <Input
              value={kit.signerTitle}
              onChange={(e) => save({ signerTitle: e.target.value })}
              placeholder="Partner"
              className={inputClass}
            />
          </Field>
        </div>
      </Card>

      <Card title="This app" hint="Make PickPDF itself carry your firm's identity.">
        <label className="flex cursor-pointer items-start gap-2 text-xs text-foreground">
          <Checkbox
            className="mt-0.5"
            checked={kit.whiteLabel}
            disabled={!pro}
            onCheckedChange={(v: boolean) => save({ whiteLabel: v })}
          />
          <span>
            <span className="flex items-center gap-1.5">
              Show my logo and firm name in the title bar {!pro && <ProBadge />}
            </span>
            <span className="block pt-0.5 text-muted-foreground">
              Replaces the PickPDF mark at the top of the window on this device.
            </span>
          </span>
        </label>
      </Card>

      <Card
        title="Share with colleagues"
        hint="Export the kit to a file and import it on another computer so everyone's documents match."
      >
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="gap-2" onClick={exportKit}>
            <Download className="h-4 w-4" /> Export brand kit
          </Button>
          <input
            ref={importInput}
            type="file"
            accept="application/json,.json"
            aria-label="Brand kit file"
            className="hidden"
            onChange={(e) => {
              void importKit(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="outline" className="gap-2" onClick={() => importInput.current?.click()}>
            <Upload className="h-4 w-4" /> Import brand kit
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
      <Card title="Document templates" hint="New documents on your letterhead, ready to edit, sign or send.">
        <Choice
          label="Template"
          value={template}
          onChange={(next) => {
            setTemplate(next);
            setPage(0);
          }}
          options={TEMPLATES}
        />
        <div className="flex flex-wrap gap-4">
          <Field label="Letterhead">
            <Choice label="Letterhead" value={layout} onChange={setLayout} options={LETTERHEAD_LAYOUTS} />
          </Field>
          <Field label="Paper">
            <Choice label="Paper" value={paper} onChange={setPaper} options={PAPERS} />
          </Field>
        </div>
      </Card>

      {template === "letter" && (
        <Card title="Letter">
          <Field label="Recipient (name and address, one line each)">
            <Textarea value={recipient} onChange={(e) => setRecipient(e.target.value)} className={areaClass} />
          </Field>
          <Field label="Subject">
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Body (leave a blank line between paragraphs)">
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className={`${areaClass} min-h-40`}
            />
          </Field>
          <Field label="Closing">
            <Input value={closing} onChange={(e) => setClosing(e.target.value)} className={inputClass} />
          </Field>
        </Card>
      )}

      {template === "invoice" && (
        <Card title="Invoice">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Invoice number">
              <Input value={number} onChange={(e) => setNumber(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Due date">
              <Input
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                placeholder="30 days from invoice"
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Bill to (name and address, one line each)">
            <Textarea value={client} onChange={(e) => setClient(e.target.value)} className={areaClass} />
          </Field>
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-[1fr_4rem_5.5rem_2rem] gap-1.5 text-[11px] text-muted-foreground">
              <span>Description</span>
              <span>Qty</span>
              <span>Rate</span>
              <span />
            </div>
            {items.map((item, index) => (
              <div key={index} className="grid grid-cols-[1fr_4rem_5.5rem_2rem] gap-1.5">
                <Input
                  aria-label={`Line ${index + 1} description`}
                  value={item.description}
                  onChange={(e) => setItem(index, { description: e.target.value })}
                  className={inputClass}
                />
                <Input
                  aria-label={`Line ${index + 1} quantity`}
                  type="number"
                  min={0}
                  step="any"
                  value={item.quantity}
                  onChange={(e) => setItem(index, { quantity: Number(e.target.value) || 0 })}
                  className={inputClass}
                />
                <Input
                  aria-label={`Line ${index + 1} rate`}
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
                  aria-label={`Remove line ${index + 1}`}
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
              <Plus className="h-4 w-4" /> Add line
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Currency">
              <Input value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Tax name">
              <Input value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Tax rate (%)">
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
          <Field label="Notes (payment terms, bank details)">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className={areaClass} />
          </Field>
          <p className="text-xs text-muted-foreground" data-testid="invoice-total">
            Total due:{" "}
            <b className="text-foreground">{formatMoney(totals.total, currency)}</b>
          </p>
        </Card>
      )}

      {template === "form" && (
        <Card title="Fillable form">
          <Field label="Title">
            <Input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Introduction">
            <Textarea value={intro} onChange={(e) => setIntro(e.target.value)} className={areaClass} />
          </Field>
          <Field label="Fields, one per line">
            <Textarea
              value={fields}
              onChange={(e) => setFields(e.target.value)}
              className={`${areaClass} min-h-48 font-mono`}
            />
          </Field>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Start a line with <code># </code> for a section heading or <code>[ ] </code> for a tick
            box. End a label with <code>+</code> for a tall, multi-line box.
          </p>
        </Card>
      )}

      <ApplyButton pro={pro} label="Create document" onClick={() => createDocument(build, fileName)} />
    </PanelLayout>
  );
}

// ---------------------------------------------------------------------------

export function PropertiesPanel({ pro, applyToDocument }: PanelProps) {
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
        title="Document properties"
        hint="The author and company a recipient sees under File → Properties. Many firms forget these and send files carrying a personal or previous author's name."
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Author">
            <Input value={authorValue} onChange={(e) => setAuthor(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Company">
            <Input value={companyValue} onChange={(e) => setCompany(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Subject">
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Keywords (comma separated)">
          <Input value={keywords} onChange={(e) => setKeywords(e.target.value)} className={inputClass} />
        </Field>
        <label className="flex cursor-pointer items-start gap-2 border-t pt-3 text-xs text-foreground">
          <Checkbox
            className="mt-0.5"
            checked={kit.stampProperties}
            onCheckedChange={(v: boolean) => save({ stampProperties: v })}
          />
          <span>
            Set author and company automatically
            <span className="block pt-0.5 text-muted-foreground">
              Whenever a branding tool is applied or a template is created.
            </span>
          </span>
        </label>
      </Card>
      <div>
        <ApplyButton
          pro={pro}
          label="Apply to document"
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
              "Document properties updated",
            )
          }
        />
      </div>
    </div>
  );
}
