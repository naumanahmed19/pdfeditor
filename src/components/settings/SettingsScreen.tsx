import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../store";
import { Button } from "../ui/button";
import { Combobox } from "../ui/combobox";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { Slider } from "../ui/slider";
import { Tip } from "../ui/tooltip";
import { cn } from "../../lib/utils";
import {
  checkConnection,
  DEFAULT_MODEL,
  GOOGLE_GENERATIVE_AI_DEFAULT_URL,
  OPENAI_DEFAULT_URL,
  OPENROUTER_DEFAULT_URL,
  VERCEL_AI_GATEWAY_DEFAULT_URL,
} from "../../lib/ai";
import {
  clearBrowserModelCache,
  type ModelLoadProgress,
  preloadBrowserModel,
  verifyBrowserModelDownloaded,
  webgpuAvailable,
} from "../../lib/browserLlm";
import {
  availableBrowserModels,
  type BrowserModelConfig,
  effectiveBrowserModel,
} from "../../lib/modelConfig";
import { isHandheldDevice } from "../../lib/device";
import { OCR_LANGUAGE_OPTIONS } from "../../lib/ocrLanguages";
import { ACCENTS } from "../../lib/accents";
import { FORM_FIELD_THEMES, setFormFieldSkin, useFormFieldSkin } from "../viewer/formFieldTheme";
import {
  setLanguagePreference,
  systemLanguageName,
  Trans,
  UI_LANGUAGES,
  useLanguagePreference,
  useTranslation,
} from "../../i18n";
import type { ProviderKind } from "../../types";

/** Labels and hints are i18n keys under `settings.providers` (Ollama and
 *  LM Studio are product names and stay as they are). */
const PROVIDERS: Array<{ value: ProviderKind; label: string; labelKey?: string; hintKey: string }> = [
  { value: "browser", label: "Built-in", labelKey: "settings.providers.browser", hintKey: "settings.providers.browserHint" },
  { value: "ollama", label: "Ollama", hintKey: "settings.providers.ollamaHint" },
  { value: "lmstudio", label: "LM Studio", hintKey: "settings.providers.lmstudioHint" },
  { value: "openai_compatible", label: "Custom API", labelKey: "settings.providers.custom", hintKey: "settings.providers.customHint" },
];

/** On a phone/tablet only a remote Custom API works: Ollama & LM Studio speak to
 *  localhost (the device itself — unreachable), and the built-in on-device model
 *  is desktop-only because its weights OOM-crash a mobile tab. */
const HANDHELD_PROVIDERS: ProviderKind[] = ["openai_compatible"];

const CUSTOM_API_PRESETS = [
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: OPENAI_DEFAULT_URL,
  },
  {
    id: "gemini",
    label: "Gemini",
    baseUrl: GOOGLE_GENERATIVE_AI_DEFAULT_URL,
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: OPENROUTER_DEFAULT_URL,
  },
  {
    id: "vercel",
    label: "Vercel AI Gateway",
    baseUrl: VERCEL_AI_GATEWAY_DEFAULT_URL,
  },
] as const;

export function SettingsScreen() {
  const app = useApp();
  const { t } = useTranslation();
  const languagePreference = useLanguagePreference();
  const s = app.settings;
  const fieldSkin = useFormFieldSkin();
  const handheld = isHandheldDevice();
  const providers = handheld
    ? PROVIDERS.filter((p) => HANDHELD_PROVIDERS.includes(p.value))
    : PROVIDERS;
  const [models, setModels] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const modelOptions = [...new Set(models.filter(Boolean))];
  const baseUrlOptions = CUSTOM_API_PRESETS.map((preset) => ({
    value: preset.baseUrl,
    label: preset.label,
  }));
  const usesGoogleApi =
    s.customBaseUrl.trim().replace(/\/+$/, "") === GOOGLE_GENERATIVE_AI_DEFAULT_URL;

  const setCustomBaseUrl = (value: string) => {
    app.setSettings({
      ...s,
      customBaseUrl: value,
    });
  };

  // A provider persisted on another device (or before this build) could be one
  // we now hide on handhelds — fall back to Custom API, the only provider a
  // phone/tablet can actually reach.
  useEffect(() => {
    if (handheld && !HANDHELD_PROVIDERS.includes(s.provider)) {
      app.setSettings({ ...s, provider: "openai_compatible" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handheld]);

  const refresh = async () => {
    setChecking(true);
    setStatus(null);
    setModels([]);
    const r = await checkConnection(app.settings);
    setChecking(false);
    setOk(r.ok);
    setModels(r.models);
    setStatus(
      r.ok
        ? t("settings.connected", { count: r.models.length })
        : t("settings.notConnected", { error: r.error ?? t("settings.serverUnreachable") }),
    );
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.provider, s.ollamaBaseUrl, s.lmStudioBaseUrl, s.customBaseUrl, s.customApiKey]);

  return (
    <div className="scrollbar-soft h-full overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-lg font-semibold">{t("settings.title")}</h1>
        <p className="pb-5 pt-1 text-sm text-muted-foreground">{t("settings.intro")}</p>

        <Panel title={t("settings.appearance")}>
          <Row title={t("settings.language")} description={t("settings.languageDescription")}>
            <Select
              value={languagePreference}
              onChange={(e) => setLanguagePreference(e.target.value)}
              aria-label={t("settings.language")}
              className="h-8 w-full px-2 text-xs sm:w-72"
            >
              <option value="system">
                {t("settings.languageSystem", { language: systemLanguageName() })}
              </option>
              {UI_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} lang={l.code}>
                  {l.nativeName}
                </option>
              ))}
            </Select>
          </Row>
          <Row title={t("settings.theme")} description={t("settings.themeDescription")}>
            <div className="inline-flex rounded-md bg-muted p-0.5">
              {(["light", "dark"] as const).map((theme) => (
                <button
                  key={theme}
                  onClick={() => {
                    if (app.theme !== theme) app.toggleTheme();
                  }}
                  className={cn(
                    "h-7 rounded-sm px-3 text-xs font-medium transition",
                    app.theme === theme
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground",
                  )}
                >
                  {t(theme === "light" ? "settings.themeLight" : "settings.themeDark")}
                </button>
              ))}
            </div>
          </Row>
          <Row
            title={t("settings.formFieldSkin")}
            description={t("settings.formFieldSkinDescription")}
          >
            <div className="inline-flex rounded-md bg-muted p-0.5">
              {(["blue", "shadcn"] as const).map((skin) => (
                <button
                  key={skin}
                  onClick={() => setFormFieldSkin(skin)}
                  className={cn(
                    "h-7 rounded-sm px-3 text-xs font-medium transition",
                    fieldSkin === skin
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground",
                  )}
                >
                  {t(`settings.formFieldSkins.${skin}`, {
                    defaultValue: FORM_FIELD_THEMES[skin].label,
                  })}
                </button>
              ))}
            </div>
          </Row>
          <Row title={t("settings.accentColor")} description={t("settings.accentColorDescription")}>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {ACCENTS.map((a) => (
                <Tip key={a.id} label={a.label}>
                  <button
                    aria-label={a.label}
                    aria-pressed={app.accent === a.id}
                    onClick={() => app.setAccent(a.id)}
                    className={cn(
                      "h-6 w-6 rounded-full border transition",
                      app.accent === a.id
                        ? "ring-2 ring-ring ring-offset-2 ring-offset-card"
                        : "border-border hover:scale-110",
                    )}
                    style={{ backgroundColor: a.swatch }}
                  />
                </Tip>
              ))}
            </div>
          </Row>
        </Panel>

        <Panel title={t("settings.aiProvider")}>
          <Row title={t("settings.provider")} description={t("settings.providerDescription")}>
            <div className="inline-flex rounded-md bg-muted p-0.5">
              {providers.map((p) => {
                const label = p.labelKey ? t(p.labelKey) : p.label;
                return (
                <Tip key={p.value} label={label} desc={t(p.hintKey)}>
                  <button
                    onClick={() => app.setSettings({ ...s, provider: p.value })}
                    className={cn(
                      "h-7 rounded-sm px-3 text-xs font-medium transition",
                      s.provider === p.value
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground",
                    )}
                  >
                    {label}
                  </button>
                </Tip>
                );
              })}
            </div>
          </Row>

          {s.provider === "ollama" && (
            <Row title={t("settings.ollamaUrl")} description={t("settings.ollamaUrlDescription")}>
              <Input
                className="w-full sm:w-64"
                value={s.ollamaBaseUrl}
                onChange={(e) => app.setSettings({ ...s, ollamaBaseUrl: e.target.value })}
              />
            </Row>
          )}
          {s.provider === "lmstudio" && (
            <Row title={t("settings.lmStudioUrl")} description={t("settings.lmStudioUrlDescription")}>
              <Input
                className="w-full sm:w-64"
                value={s.lmStudioBaseUrl}
                onChange={(e) => app.setSettings({ ...s, lmStudioBaseUrl: e.target.value })}
              />
            </Row>
          )}
          {s.provider === "openai_compatible" && (
            <>
              <Row
                title={t("settings.apiBaseUrl")}
                description={t("settings.apiBaseUrlDescription")}
              >
                <Combobox
                  value={s.customBaseUrl}
                  options={baseUrlOptions}
                  onValueChange={setCustomBaseUrl}
                  placeholder="https://api.example.com/v1"
                  searchPlaceholder={t("settings.apiBaseUrlSearch")}
                  emptyText={t("settings.apiBaseUrlEmpty")}
                  allowCustom
                  aria-label={t("settings.apiBaseUrl")}
                  className="w-full sm:w-80"
                />
              </Row>
              <Row
                title={t("settings.apiKey")}
                description={t(usesGoogleApi ? "settings.apiKeyGoogle" : "settings.apiKeyBearer")}
              >
                <Input
                  className="w-full sm:w-64"
                  type="password"
                  value={s.customApiKey}
                  onChange={(e) => app.setSettings({ ...s, customApiKey: e.target.value })}
                />
              </Row>
            </>
          )}

          {s.provider === "browser" ? (
            <BrowserModelSection handheld={handheld} />
          ) : (
            <Row
              title={t("settings.model")}
              description={
                s.provider === "openai_compatible"
                  ? t("settings.modelDescriptionCustom")
                  : t("settings.modelDescription", { model: DEFAULT_MODEL })
              }
            >
              <Combobox
                value={s.model}
                options={modelOptions.map((m) => ({ value: m }))}
                onValueChange={(model) => app.setSettings({ ...s, model })}
                placeholder={t("settings.modelPlaceholder")}
                searchPlaceholder={t("settings.modelSearch")}
                emptyText={t("settings.modelEmpty")}
                allowCustom
                aria-label={t("settings.model")}
                className="w-full sm:w-80"
              />
            </Row>
          )}

          {s.provider !== "browser" && (
            <Row
              title={t("settings.connection")}
              description={status ?? t("settings.checking")}
              descriptionClass={ok === false ? "text-destructive" : ok ? "text-emerald-600" : undefined}
            >
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void refresh()} disabled={checking}>
                {checking ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {t("settings.test")}
              </Button>
            </Row>
          )}

        </Panel>

        <Panel title={t("settings.generation")}>
          <Row title={t("settings.temperature")} description={t("settings.temperatureDescription")}>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <Slider
                className="w-40"
                aria-label={t("settings.temperature")}
                min={0}
                max={1}
                step={0.1}
                value={s.temperature}
                onValueChange={(v) => app.setSettings({ ...s, temperature: v })}
              />
              <span className="w-6 tabular-nums">{s.temperature.toFixed(1)}</span>
            </div>
          </Row>
          <Row
            title={t("settings.documentContext")}
            description={t("settings.documentContextDescription")}
          >
            <Select
              value={s.contextChars}
              onChange={(e) => app.setSettings({ ...s, contextChars: Number(e.target.value) })}
              aria-label={t("settings.documentContextLabel")}
              className="h-8 w-36 px-2 text-xs"
            >
              {[4000, 8000, 14000, 24000, 40000].map((n) => (
                <option key={n} value={n}>
                  {t("settings.chars", { count: n })}
                </option>
              ))}
            </Select>
          </Row>
        </Panel>

        <Panel title={t("settings.ocr")}>
          <Row
            title={t("settings.recognitionLanguage")}
            description={t("settings.recognitionLanguageDescription")}
          >
            <Combobox
              value={app.ocrLanguage}
              options={[...OCR_LANGUAGE_OPTIONS]}
              onValueChange={app.setOcrLanguage}
              showLabel
              searchPlaceholder={t("settings.searchLanguages")}
              emptyText={t("settings.noMatchingLanguage")}
              aria-label={t("settings.ocrLanguageLabel")}
              className="h-8 w-full text-xs sm:w-56"
            />
          </Row>
        </Panel>

        {!handheld && (
          <p className="pt-4 text-xs text-muted-foreground">
            <Trans
              i18nKey="settings.tipOllama"
              components={{ code: <code className="rounded bg-muted px-1 py-0.5" /> }}
            />
          </p>
        )}
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="pb-5">
      <p className="pb-2 text-sm font-medium">{title}</p>
      <div className="overflow-hidden rounded-md border bg-card">{children}</div>
    </div>
  );
}

function Row({
  title,
  description,
  descriptionClass,
  children,
}: {
  title: string;
  description?: string;
  descriptionClass?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 border-t px-4 py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-sm">{title}</p>
        {description && (
          <p className={cn("pt-0.5 text-xs text-muted-foreground", descriptionClass)}>
            {description}
          </p>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

type DownloadState = "checking" | "idle" | "downloading" | "preparing" | "ready" | "error";

/**
 * The built-in model chooser: a segmented picker on desktop (Gemma 4 vs the
 * lightweight Qwen2.5), or a locked note on phones/tablets — which are pinned to
 * the mobile-safe model because Gemma 4's ~3 GB weights OOM-crash a mobile tab.
 * Below it, download controls for whichever model is selected.
 */
function BrowserModelSection({ handheld }: { handheld: boolean }) {
  const app = useApp();
  const { t } = useTranslation();
  const s = app.settings;
  const models = availableBrowserModels(handheld);
  const selected = effectiveBrowserModel(s.browserModelId, handheld);

  return (
    <>
      <Row
        title={t("settings.model")}
        description={
          handheld ? t("settings.builtInModelHandheld") : t("settings.builtInModelDesktop")
        }
      >
        {handheld ? (
          <span className="inline-flex items-center rounded-md border border-input bg-muted/60 px-2.5 py-1 text-xs font-medium">
            {selected.name}
          </span>
        ) : (
          <div className="flex flex-wrap justify-end gap-0.5 rounded-md bg-muted p-0.5">
            {models.map((m) => (
              <Tip key={m.id} label={m.name} desc={`${m.blurb} (${m.sizeLabel})`}>
                <button
                  onClick={() => app.setSettings({ ...s, browserModelId: m.id })}
                  className={cn(
                    "h-7 rounded-sm px-3 text-xs font-medium transition",
                    selected.id === m.id
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground",
                  )}
                >
                  {m.name}
                </button>
              </Tip>
            ))}
          </div>
        )}
      </Row>
      {/* Remount on model switch so download state reflects the selected model. */}
      <BrowserModelPanel key={selected.id} model={selected} />
    </>
  );
}

/**
 * Download status, progress and controls for a given built-in model — lets
 * users pre-download it, watch progress, retry a failed load, or clear a bad
 * cache, all without having to start a chat.
 */
function BrowserModelPanel({ model }: { model: BrowserModelConfig }) {
  const { t } = useTranslation();
  const [state, setState] = useState<DownloadState>("checking");
  const [progress, setProgress] = useState<ModelLoadProgress | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const handheld = isHandheldDevice();
  const gpu = webgpuAvailable();

  useEffect(() => {
    let alive = true;
    void verifyBrowserModelDownloaded(model).then((ready) => {
      if (alive) setState(ready ? "ready" : "idle");
    });
    return () => {
      alive = false;
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, [model]);

  const start = async () => {
    setError("");
    setProgress(null);
    setState("downloading");
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      await preloadBrowserModel(model, (p) => {
        if (!mountedRef.current) return;
        setProgress(p);
        setState(p.phase === "preparing" ? "preparing" : "downloading");
      }, ac.signal);
      if (mountedRef.current) {
        setState("ready");
        setProgress(null);
        toast.success(t("settings.modelReady", { model: model.name }));
      }
    } catch (e) {
      if (!mountedRef.current) return;
      if ((e as Error).name === "AbortError") {
        setState((await verifyBrowserModelDownloaded(model)) ? "ready" : "idle");
      } else {
        setError((e as Error).message || t("settings.downloadFailed"));
        setState("error");
      }
    } finally {
      if (mountedRef.current) abortRef.current = null;
    }
  };

  const cancel = () => abortRef.current?.abort();

  const clear = async () => {
    cancel();
    try {
      await clearBrowserModelCache();
      if (!mountedRef.current) return;
      setState("idle");
      setProgress(null);
      setError("");
      toast.success(t("settings.cacheCleared"));
    } catch (e) {
      if (!mountedRef.current) return;
      setError((e as Error).message || t("settings.clearCacheFailed"));
      setState("error");
    }
  };

  const busy = state === "downloading" || state === "preparing";
  const pct = progress?.pct ?? null;

  return (
    <div className="border-t px-4 py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <p className="text-sm">{t("settings.download")}</p>
          <p className="pt-0.5 text-xs text-muted-foreground">
            {t("settings.downloadDescription", { model: model.name, size: model.sizeLabel })}{" "}
            {handheld
              ? t("settings.downloadHandheld")
              : gpu
                ? t("settings.downloadGpu")
                : t("settings.downloadNoGpu")}
          </p>
        </div>
        <div className="shrink-0">
          {state === "checking" && (
            <span className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("settings.checkingCache")}
            </span>
          )}
          {state === "ready" && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-600">
              <Check className="h-3.5 w-3.5" /> {t("settings.readyOffline")}
            </span>
          )}
          {state === "idle" && (
            <Button size="sm" className="gap-1.5" onClick={() => void start()}>
              <Download className="h-3.5 w-3.5" /> {t("settings.downloadModel")}
            </Button>
          )}
          {state === "error" && (
            <Button size="sm" className="gap-1.5" onClick={() => void start()}>
              <RefreshCw className="h-3.5 w-3.5" /> {t("settings.retry")}
            </Button>
          )}
          {busy && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={cancel}>
              <X className="h-3.5 w-3.5" /> {t("settings.cancel")}
            </Button>
          )}
        </div>
      </div>

      {busy && (
        <div className="pt-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full bg-primary transition-all",
                pct === null && "animate-pulse",
              )}
              style={{ width: pct === null ? "100%" : `${pct}%` }}
            />
          </div>
          <p className="pt-1.5 text-xs text-muted-foreground">
            {progress?.text || t("settings.starting")}
          </p>
        </div>
      )}

      {state === "error" && error && (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {(state === "ready" || state === "error") && (
        <button
          onClick={() => void clear()}
          className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
        >
          <Trash2 className="h-3 w-3" /> {t("settings.clearCache")}
        </button>
      )}
    </div>
  );
}
