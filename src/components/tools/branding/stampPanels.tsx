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
import { useTranslation } from "../../../i18n";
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
const SCOPES: ReadonlyArray<{ id: Scope; label: string; key: string }> = [
  { id: "all", label: "All pages", key: "allPages" },
  { id: "first", label: "First page only", key: "firstPageOnly" },
];

type Translate = ReturnType<typeof useTranslation>["t"];

function scopeOptions(t: Translate) {
  return SCOPES.map((s) => ({ id: s.id, label: t(`branding.common.${s.key}`, { defaultValue: s.label }) }));
}

/** Layout lists come from the drawing code in English; label them in the UI language. */
function layoutOptions<T extends string>(
  t: Translate,
  group: "letterheadLayouts" | "coverLayouts",
  layouts: ReadonlyArray<{ id: T; label: string; hint: string }>,
) {
  return layouts.map((l) => ({
    id: l.id,
    label: t(`branding.${group}.${l.id}.label`, { defaultValue: l.label }),
    hint: t(`branding.${group}.${l.id}.hint`, { defaultValue: l.hint }),
  }));
}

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
  const { t } = useTranslation();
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
      t("branding.letterhead.added"),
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
          <NoDocument what={t("branding.letterhead.noDocument")} />
        )
      }
    >
      <Card
        title={t("branding.letterhead.title")}
        hint={t("branding.letterhead.hint")}
      >
        <Field label={t("branding.common.layout")}>
          <Choice
            label={t("branding.common.layout")}
            value={layout}
            onChange={setLayout}
            options={layoutOptions(t, "letterheadLayouts", LETTERHEAD_LAYOUTS)}
          />
        </Field>
        <Field label={t("branding.common.pages")}>
          <Choice label={t("branding.common.pages")} value={scope} onChange={setScope} options={scopeOptions(t)} />
        </Field>
        <div>
          <Toggle checked={makeRoom} onChange={setMakeRoom}>
            {t("branding.letterhead.makeRoom")}
          </Toggle>
          <p className="pt-1 text-xs text-muted-foreground">{t("branding.letterhead.makeRoomHint")}</p>
        </div>
      </Card>
      <ApplyButton pro={pro} label={t("branding.letterhead.apply")} onClick={apply} disabled={!hasDocument} />
    </PanelLayout>
  );
}

// ---------------------------------------------------------------------------

export function CoverPanel({ active, pro, applyToDocument }: PanelProps) {
  const { t } = useTranslation();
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
    applyToDocument((bytes) => applyCoverPage(bytes, content), t("branding.cover.added"));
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
          <NoDocument what={t("branding.cover.noDocument")} />
        )
      }
    >
      <Card
        title={t("branding.cover.title")}
        hint={t("branding.cover.hint")}
      >
        <Field label={t("branding.common.layout")}>
          <Choice
            label={t("branding.common.layout")}
            value={layout}
            onChange={setLayout}
            options={layoutOptions(t, "coverLayouts", COVER_LAYOUTS)}
          />
        </Field>
        <Field label={t("branding.common.title")}>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Annual Compliance Review"
            className={inputClass}
          />
        </Field>
        <Field label={t("branding.cover.subtitle")}>
          <Input
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Findings and recommendations"
            className={inputClass}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("branding.cover.preparedFor")}>
            <Input value={preparedFor} onChange={(e) => setPreparedFor(e.target.value)} className={inputClass} />
          </Field>
          <Field label={t("branding.cover.reference")}>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label={t("branding.common.date")}>
          <Input value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
      </Card>
      <ApplyButton pro={pro} label={t("branding.cover.apply")} onClick={apply} disabled={!hasDocument} />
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
  { value: 0.08, label: "Faint", key: "faint" },
  { value: 0.15, label: "Medium", key: "medium" },
  { value: 0.25, label: "Strong", key: "strong" },
];
const CUSTOM = "__custom";

export function StampPanel({ active, pro, applyToDocument }: PanelProps) {
  const { t } = useTranslation();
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
      mode === "stamp" ? t("branding.stamp.stampAdded") : t("branding.stamp.watermarkAdded"),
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
          <NoDocument what={t("branding.stamp.noDocument")} />
        )
      }
    >
      <Card title={t("branding.stamp.title")} hint={t("branding.stamp.hint")}>
        <Choice
          label={t("branding.stamp.kind")}
          value={mode}
          onChange={setMode}
          options={[
            { id: "stamp", label: t("branding.stamp.stamp"), hint: t("branding.stamp.stampHint") },
            { id: "watermark", label: t("branding.stamp.watermark"), hint: t("branding.stamp.watermarkHint") },
          ]}
        />
        {mode === "stamp" ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("branding.stamp.wording")}>
                <Select
                  value={preset}
                  onChange={(e) => setPreset(e.target.value)}
                  aria-label={t("branding.stamp.stampWording")}
                  className={inputClass}
                >
                  {STAMP_LABELS.map((option) => (
                    <option key={option} value={option}>
                      {option.charAt(0) + option.slice(1).toLowerCase()}
                    </option>
                  ))}
                  <option value={CUSTOM}>{t("branding.stamp.custom")}</option>
                </Select>
              </Field>
              {preset === CUSTOM && (
                <Field label={t("branding.stamp.customWording")}>
                  <Input
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder="Without prejudice"
                    className={inputClass}
                  />
                </Field>
              )}
            </div>
            <Field label={t("branding.stamp.position")}>
              <Choice
                label={t("branding.stamp.position")}
                value={corner}
                onChange={setCorner}
                options={CORNERS.map((c) => ({
                  id: c.id,
                  label: t(`branding.stamp.corners.${c.id}`, { defaultValue: c.label }),
                }))}
              />
            </Field>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <Toggle checked={showFirm} onChange={setShowFirm}>
                {t("branding.common.firmName")}
              </Toggle>
              <Toggle checked={showDate} onChange={setShowDate}>
                {t("branding.common.todaysDate")}
              </Toggle>
            </div>
          </>
        ) : (
          <>
            <Field label={t("branding.stamp.show")}>
              <Choice
                label={t("branding.stamp.watermarkContent")}
                value={kind}
                onChange={setKind}
                options={[
                  { id: "text", label: t("branding.stamp.wording") },
                  { id: "logo", label: t("branding.common.logo") },
                ]}
              />
            </Field>
            {kind === "text" && (
              <Field label={t("branding.stamp.wording")}>
                <Input
                  value={wording}
                  onChange={(e) => setWording(e.target.value)}
                  placeholder={watermarkText}
                  className={inputClass}
                />
              </Field>
            )}
            <Field label={t("branding.stamp.strength")}>
              <Choice
                label={t("branding.stamp.strength")}
                value={String(opacity)}
                onChange={(value) => setOpacity(Number(value))}
                options={OPACITIES.map((o) => ({
                  id: String(o.value),
                  label: t(`branding.stamp.opacities.${o.key}`, { defaultValue: o.label }),
                }))}
              />
            </Field>
          </>
        )}
        <Field label={t("branding.common.pages")}>
          <Choice label={t("branding.common.pages")} value={scope} onChange={setScope} options={scopeOptions(t)} />
        </Field>
      </Card>
      <ApplyButton
        pro={pro}
        label={mode === "stamp" ? t("branding.stamp.applyStamp") : t("branding.stamp.applyWatermark")}
        onClick={apply}
        disabled={!hasDocument}
      />
    </PanelLayout>
  );
}

// ---------------------------------------------------------------------------

export function SignaturePanel({ active, pro, applyToDocument }: PanelProps) {
  const { t } = useTranslation();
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
    applyToDocument((bytes) => run(bytes, page), t("branding.signature.added"));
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
          <NoDocument what={t("branding.signature.noDocument")} />
        )
      }
    >
      <Card
        title={t("branding.signature.title")}
        hint={t("branding.signature.hint")}
      >
        <Field label={t("branding.common.closing")}>
          <Input value={closing} onChange={(e) => setClosing(e.target.value)} className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("branding.common.name")}>
            <Input
              value={name}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Jordan Avery"
              className={inputClass}
            />
          </Field>
          <Field label={t("branding.common.title")}>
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
            {t("branding.common.firmName")}
          </Toggle>
          <Toggle checked={showDate} onChange={setShowDate}>
            {t("branding.common.todaysDate")}
          </Toggle>
          <Toggle checked={showLogo} onChange={setShowLogo} disabled={!kit.logoDataUrl}>
            {t("branding.common.logo")}
          </Toggle>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t("branding.signature.side")}>
            <Choice
              label={t("branding.signature.side")}
              value={side}
              onChange={setSide}
              options={[
                { id: "left", label: t("branding.signature.left") },
                { id: "right", label: t("branding.signature.right") },
              ]}
            />
          </Field>
          <Field label={t("branding.signature.fromBottom")}>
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
      <ApplyButton pro={pro} label={t("branding.signature.apply", { page: page + 1 })} onClick={apply} disabled={!hasDocument} />
    </PanelLayout>
  );
}
