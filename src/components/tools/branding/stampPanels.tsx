import { useEffect, useState } from "react";
import { useApp } from "../../../store";
import { useBrandKit } from "../../../lib/brandKit";
import { applyCoverPage, COVER_LAYOUTS, type CoverLayout } from "../../../lib/branding/cover";
import { formatDate } from "../../../lib/branding/draw";
import {
  applyLetterhead,
  LETTERHEAD_LAYOUTS,
  type LetterheadLayout,
} from "../../../lib/branding/letterhead";
import { applySignatureBlock } from "../../../lib/branding/signature";
import {
  applyBrandStamp,
  applyBrandWatermark,
  STAMP_LABELS,
  type StampCorner,
  type WatermarkKind,
} from "../../../lib/branding/stamp";
import { Checkbox } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { Select } from "../../ui/select";
import {
  ApplyButton,
  Card,
  Choice,
  Field,
  LivePreview,
  NoDocument,
  PageNav,
  PanelLayout,
  inputClass,
  useApplied,
  usePageSource,
  type PanelProps,
} from "./parts";

type Scope = "all" | "first";
const SCOPES: ReadonlyArray<{ id: Scope; label: string }> = [
  { id: "all", label: "All pages" },
  { id: "first", label: "First page only" },
];

/** Preview paging over the open document, clamped as pages come and go. */
function useDocPages(initial: "first" | "last" = "first") {
  const app = useApp();
  const [page, setPage] = useState(() => (initial === "last" ? Math.max(0, app.numPages - 1) : 0));
  const clamped = Math.min(page, Math.max(0, app.numPages - 1));
  const source = usePageSource(app.docBytes, app.docVersion);
  return {
    app,
    page: clamped,
    setPage,
    source,
    hasDocument: Boolean(app.pdf && app.docBytes && app.numPages > 0),
  };
}

function Toggle({
  checked,
  onChange,
  children,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
      <Checkbox checked={checked} disabled={disabled} onCheckedChange={(v: boolean) => onChange(v)} />
      {children}
    </label>
  );
}

// ---------------------------------------------------------------------------

export function LetterheadPanel({ active, pro, applyToDocument }: PanelProps) {
  const kit = useBrandKit();
  const { app, page, setPage, source, hasDocument } = useDocPages();
  const [layout, setLayout] = useState<LetterheadLayout>("classic");
  const [scope, setScope] = useState<Scope>("all");
  const [makeRoom, setMakeRoom] = useState(false);
  const deps = [kit, layout, scope, makeRoom];
  const { applied, markApplied } = useApplied(app.docVersion, deps);

  const build = async () => {
    const base = await source(page);
    if (applied) return base;
    return applyLetterhead(base, {
      kit,
      layout,
      makeRoom,
      pages: scope === "all" || page === 0 ? null : [],
    });
  };
  const apply = () => {
    markApplied();
    applyToDocument(
      (bytes) =>
        applyLetterhead(bytes, { kit, layout, makeRoom, pages: scope === "first" ? [0] : null }),
      "Letterhead added",
    );
  };

  return (
    <PanelLayout
      preview={
        hasDocument ? (
          <LivePreview
            testId="letterhead-preview"
            active={active}
            build={build}
            deps={[...deps, page, app.docVersion, applied]}
            footer={<PageNav page={page} count={app.numPages} onChange={setPage} />}
          />
        ) : (
          <NoDocument what="apply your letterhead" />
        )
      }
    >
      <Card
        title="Letterhead"
        hint="Your logo, firm name and tagline across the top of the page, and your contact line at the bottom. Edit them in Brand kit."
      >
        <Field label="Layout">
          <Choice label="Layout" value={layout} onChange={setLayout} options={LETTERHEAD_LAYOUTS} />
        </Field>
        <Field label="Pages">
          <Choice label="Pages" value={scope} onChange={setScope} options={SCOPES} />
        </Field>
        <div>
          <Toggle checked={makeRoom} onChange={setMakeRoom}>
            Make room for it
          </Toggle>
          <p className="pt-1 text-xs text-muted-foreground">
            Shrinks the page slightly so the letterhead never covers a title or text near the
            edge. Use it for documents with narrow margins.
          </p>
        </div>
      </Card>
      <ApplyButton pro={pro} label="Apply letterhead" onClick={apply} disabled={!hasDocument} />
    </PanelLayout>
  );
}

// ---------------------------------------------------------------------------

export function CoverPanel({ active, pro, applyToDocument }: PanelProps) {
  const kit = useBrandKit();
  const { app, source, hasDocument } = useDocPages();
  const [layout, setLayout] = useState<CoverLayout>("classic");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [preparedFor, setPreparedFor] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(() => formatDate());
  const deps = [kit, layout, title, subtitle, preparedFor, reference, date];
  const { applied, markApplied } = useApplied(app.docVersion, deps);
  const content = { kit, layout, title, subtitle, preparedFor, reference, date };

  // The document's name is a sensible starting title.
  useEffect(() => {
    if (!title && app.docName) setTitle(app.docName.replace(/\.pdf$/i, ""));
    // Only when a document is first seen; never overwrite what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.docName]);

  const build = async () => {
    const base = await source(0);
    return applied ? base : applyCoverPage(base, content);
  };
  const apply = () => {
    markApplied();
    applyToDocument((bytes) => applyCoverPage(bytes, content), "Cover page added");
  };

  return (
    <PanelLayout
      preview={
        hasDocument ? (
          <LivePreview
            testId="cover-preview"
            active={active}
            build={build}
            deps={[...deps, app.docVersion, applied]}
          />
        ) : (
          <NoDocument what="add a cover page" />
        )
      }
    >
      <Card
        title="Cover page"
        hint="A branded first page for bundles, reports and client packs. It is inserted before page 1, at the same page size."
      >
        <Field label="Layout">
          <Choice label="Layout" value={layout} onChange={setLayout} options={COVER_LAYOUTS} />
        </Field>
        <Field label="Title">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Annual Compliance Review"
            className={inputClass}
          />
        </Field>
        <Field label="Subtitle">
          <Input
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Findings and recommendations"
            className={inputClass}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Prepared for">
            <Input value={preparedFor} onChange={(e) => setPreparedFor(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Reference">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="Date">
          <Input value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
      </Card>
      <ApplyButton pro={pro} label="Insert cover page" onClick={apply} disabled={!hasDocument} />
    </PanelLayout>
  );
}

// ---------------------------------------------------------------------------

const CORNERS: ReadonlyArray<{ id: StampCorner; label: string }> = [
  { id: "top-right", label: "Top right" },
  { id: "top-left", label: "Top left" },
  { id: "bottom-right", label: "Bottom right" },
  { id: "bottom-left", label: "Bottom left" },
];
const OPACITIES = [
  { value: 0.08, label: "Faint" },
  { value: 0.15, label: "Medium" },
  { value: 0.25, label: "Strong" },
];
const CUSTOM = "__custom";

export function StampPanel({ active, pro, applyToDocument }: PanelProps) {
  const kit = useBrandKit();
  const { app, page, setPage, source, hasDocument } = useDocPages();
  const [mode, setMode] = useState<"stamp" | "watermark">("stamp");
  const [scope, setScope] = useState<Scope>("all");

  const [preset, setPreset] = useState<string>(STAMP_LABELS[0]);
  const [customLabel, setCustomLabel] = useState("");
  const [showFirm, setShowFirm] = useState(true);
  const [showDate, setShowDate] = useState(true);
  const [corner, setCorner] = useState<StampCorner>("top-right");

  const [kind, setKind] = useState<WatermarkKind>("text");
  const [wording, setWording] = useState("");
  const [opacity, setOpacity] = useState(0.15);
  const firm = kit.firmName.trim();
  const watermarkText = wording.trim() || (firm ? `CONFIDENTIAL — ${firm}` : "CONFIDENTIAL");

  const label = preset === CUSTOM ? customLabel : preset;
  const deps = [kit, mode, scope, label, showFirm, showDate, corner, kind, watermarkText, opacity];
  const { applied, markApplied } = useApplied(app.docVersion, deps);

  const run = (bytes: Uint8Array, pages: number[] | null) =>
    mode === "stamp"
      ? applyBrandStamp(bytes, {
          kit,
          label,
          showFirm,
          date: showDate ? formatDate() : "",
          corner,
          pages,
        })
      : applyBrandWatermark(bytes, { kit, kind, text: watermarkText, opacity, pages });

  const build = async () => {
    const base = await source(page);
    if (applied) return base;
    return run(base, scope === "all" || page === 0 ? null : []);
  };
  const apply = () => {
    markApplied();
    applyToDocument(
      (bytes) => run(bytes, scope === "first" ? [0] : null),
      mode === "stamp" ? "Stamp added" : "Watermark added",
    );
  };

  return (
    <PanelLayout
      preview={
        hasDocument ? (
          <LivePreview
            testId="stamp-preview"
            active={active}
            build={build}
            deps={[...deps, page, app.docVersion, applied]}
            footer={<PageNav page={page} count={app.numPages} onChange={setPage} />}
          />
        ) : (
          <NoDocument what="stamp it" />
        )
      }
    >
      <Card title="Stamps & watermarks" hint="Marks in your accent colour, carrying your firm's name.">
        <Choice
          label="Kind of mark"
          value={mode}
          onChange={setMode}
          options={[
            { id: "stamp", label: "Stamp", hint: "A bordered office stamp in a corner" },
            { id: "watermark", label: "Watermark", hint: "Faint wording or your logo across the page" },
          ]}
        />
        {mode === "stamp" ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Wording">
                <Select
                  value={preset}
                  onChange={(e) => setPreset(e.target.value)}
                  aria-label="Stamp wording"
                  className={inputClass}
                >
                  {STAMP_LABELS.map((option) => (
                    <option key={option} value={option}>
                      {option.charAt(0) + option.slice(1).toLowerCase()}
                    </option>
                  ))}
                  <option value={CUSTOM}>Custom…</option>
                </Select>
              </Field>
              {preset === CUSTOM && (
                <Field label="Custom wording">
                  <Input
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder="Without prejudice"
                    className={inputClass}
                  />
                </Field>
              )}
            </div>
            <Field label="Position">
              <Choice label="Position" value={corner} onChange={setCorner} options={CORNERS} />
            </Field>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <Toggle checked={showFirm} onChange={setShowFirm}>
                Firm name
              </Toggle>
              <Toggle checked={showDate} onChange={setShowDate}>
                Today's date
              </Toggle>
            </div>
          </>
        ) : (
          <>
            <Field label="Show">
              <Choice
                label="Watermark content"
                value={kind}
                onChange={setKind}
                options={[
                  { id: "text", label: "Wording" },
                  { id: "logo", label: "Logo" },
                ]}
              />
            </Field>
            {kind === "text" && (
              <Field label="Wording">
                <Input
                  value={wording}
                  onChange={(e) => setWording(e.target.value)}
                  placeholder={watermarkText}
                  className={inputClass}
                />
              </Field>
            )}
            <Field label="Strength">
              <Choice
                label="Strength"
                value={String(opacity)}
                onChange={(value) => setOpacity(Number(value))}
                options={OPACITIES.map((o) => ({ id: String(o.value), label: o.label }))}
              />
            </Field>
          </>
        )}
        <Field label="Pages">
          <Choice label="Pages" value={scope} onChange={setScope} options={SCOPES} />
        </Field>
      </Card>
      <ApplyButton
        pro={pro}
        label={mode === "stamp" ? "Apply stamp" : "Apply watermark"}
        onClick={apply}
        disabled={!hasDocument}
      />
    </PanelLayout>
  );
}

// ---------------------------------------------------------------------------

export function SignaturePanel({ active, pro, applyToDocument }: PanelProps) {
  const kit = useBrandKit();
  const { app, page, setPage, source, hasDocument } = useDocPages("last");
  const [closing, setClosing] = useState("Yours sincerely,");
  const [signerName, setSignerName] = useState<string | null>(null);
  const [signerTitle, setSignerTitle] = useState<string | null>(null);
  const [showFirm, setShowFirm] = useState(true);
  const [showLogo, setShowLogo] = useState(false);
  const [showDate, setShowDate] = useState(true);
  const [side, setSide] = useState<"left" | "right">("left");
  const [fromBottom, setFromBottom] = useState(72);
  // Until edited here, the block follows the brand kit's default signatory.
  const name = signerName ?? kit.signerName;
  const jobTitle = signerTitle ?? kit.signerTitle;
  const deps = [kit, closing, name, jobTitle, showFirm, showLogo, showDate, side, fromBottom];
  const { applied, markApplied } = useApplied(app.docVersion, deps);

  const run = (bytes: Uint8Array, pageIndex: number) =>
    applySignatureBlock(bytes, {
      kit,
      closing,
      signerName: name,
      signerTitle: jobTitle,
      showFirm,
      showLogo,
      date: showDate ? formatDate() : "",
      side,
      fromBottom,
      pageIndex,
    });
  const build = async () => {
    const base = await source(page);
    return applied ? base : run(base, 0);
  };
  const apply = () => {
    markApplied();
    applyToDocument((bytes) => run(bytes, page), "Signature block added");
  };

  return (
    <PanelLayout
      preview={
        hasDocument ? (
          <LivePreview
            testId="signature-preview"
            active={active}
            build={build}
            deps={[...deps, page, app.docVersion, applied]}
            footer={<PageNav page={page} count={app.numPages} onChange={setPage} />}
          />
        ) : (
          <NoDocument what="add a signature block" />
        )
      }
    >
      <Card
        title="Signature block"
        hint="A consistent sign-off with room to sign. It goes on the page shown in the preview."
      >
        <Field label="Closing">
          <Input value={closing} onChange={(e) => setClosing(e.target.value)} className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name">
            <Input
              value={name}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Jordan Avery"
              className={inputClass}
            />
          </Field>
          <Field label="Title">
            <Input
              value={jobTitle}
              onChange={(e) => setSignerTitle(e.target.value)}
              placeholder="Partner"
              className={inputClass}
            />
          </Field>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Toggle checked={showFirm} onChange={setShowFirm}>
            Firm name
          </Toggle>
          <Toggle checked={showDate} onChange={setShowDate}>
            Today's date
          </Toggle>
          <Toggle checked={showLogo} onChange={setShowLogo} disabled={!kit.logoDataUrl}>
            Logo
          </Toggle>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Side">
            <Choice
              label="Side"
              value={side}
              onChange={setSide}
              options={[
                { id: "left", label: "Left" },
                { id: "right", label: "Right" },
              ]}
            />
          </Field>
          <Field label="Distance from bottom (pt)">
            <Input
              type="number"
              min={24}
              step={12}
              value={fromBottom}
              onChange={(e) => setFromBottom(Math.max(24, Number(e.target.value) || 24))}
              className={`${inputClass} w-24`}
            />
          </Field>
        </div>
      </Card>
      <ApplyButton pro={pro} label={`Add to page ${page + 1}`} onClick={apply} disabled={!hasDocument} />
    </PanelLayout>
  );
}
