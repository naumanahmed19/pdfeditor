import { useState } from "react";
import { Download, Lock } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { toast } from "sonner";
import { useApp } from "../../store";
import i18n, { useTranslation } from "../../i18n";
import { A4, BrandingError } from "../../lib/branding/draw";
import { canPreviewPro, setDevProPreview, useProSource } from "../../lib/pro";
import { openExternal } from "../../lib/tauri";
import { Button } from "../ui/button";
import { ProBadge } from "../ui/pro-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { BrandKitPanel, PropertiesPanel, TemplatesPanel } from "./branding/kitPanels";
import type { PanelProps } from "./branding/parts";
import { CoverPanel, LetterheadPanel, SignaturePanel, StampPanel } from "./branding/stampPanels";
import { ToolPageContainer, ToolPageHeader } from "./ToolPageHeader";

const DOWNLOAD_URL = "https://pickpdf.app/download";

const TABS = [
  { id: "kit", Panel: BrandKitPanel },
  { id: "letterhead", Panel: LetterheadPanel },
  { id: "cover", Panel: CoverPanel },
  { id: "stamp", Panel: StampPanel },
  { id: "signature", Panel: SignaturePanel },
  { id: "templates", Panel: TemplatesPanel },
  { id: "properties", Panel: PropertiesPanel },
] as const;

type TabId = (typeof TABS)[number]["id"];

function describe(error: unknown): string {
  return error instanceof Error ? error.message : i18n.t("branding.screen.unknownError");
}

/**
 * Branding: one brand kit and the tools that put it on documents. Anyone can
 * set up the kit and see real previews; writing to a document is the Pro step.
 */
export function BrandingScreen() {
  const { t } = useTranslation();
  const app = useApp();
  const proSource = useProSource();
  const pro = proSource !== null;
  const [tab, setTab] = useState<TabId>("kit");

  const applyToDocument: PanelProps["applyToDocument"] = (op, done) => {
    // The buttons are locked without Pro; this guard is the actual gate.
    if (!pro) return;
    void (async () => {
      // Surface fixable problems (a missing title, an undrawable character)
      // in plain words before touching the real document.
      try {
        const probe = await PDFDocument.create();
        probe.addPage(A4);
        await op(await probe.save());
      } catch (error) {
        toast.error(error instanceof BrandingError ? error.message : t("branding.screen.couldNotApply", { error: describe(error) }));
        return;
      }
      await app.applyBytesOp(op, done);
    })();
  };

  const createDocument: PanelProps["createDocument"] = (build, name) => {
    if (!pro) return;
    void (async () => {
      try {
        const bytes = await build();
        await app.openBytes(bytes, name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Document.pdf");
        toast.success(t("branding.screen.documentCreated"));
      } catch (error) {
        toast.error(
          error instanceof BrandingError ? error.message : t("branding.screen.couldNotCreate", { error: describe(error) }),
        );
      }
    })();
  };

  return (
    <div className="scrollbar-soft h-full overflow-y-auto p-6">
      <ToolPageContainer width="full">
        <div className="mx-auto max-w-5xl">
          <ToolPageHeader
            title={t("tools.branding.title")}
            description={t("branding.screen.description")}
            actions={
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                disabled={!app.pdf}
                onClick={() => void app.downloadCurrent()}
              >
                <Download className="h-4 w-4" /> {t("branding.screen.savePdf")}
              </Button>
            }
          />

          {!pro && (
            <div
              data-testid="pro-lock"
              className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4"
            >
              <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <div className="min-w-48 flex-1 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  {t("branding.screen.proLockTitle")} <ProBadge />
                </p>
                <p className="pt-0.5 text-xs text-muted-foreground">
                  {t("branding.screen.proLockBody")}
                </p>
              </div>
              <Button size="sm" onClick={() => void openExternal(DOWNLOAD_URL)}>
                {t("branding.screen.getDesktopApp")}
              </Button>
              {canPreviewPro && (
                <Button size="sm" variant="outline" onClick={() => setDevProPreview(true)}>
                  {t("branding.screen.previewAsPro")}
                </Button>
              )}
            </div>
          )}
          {proSource === "dev-preview" && (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-xs text-muted-foreground">
              <span className="flex-1">{t("branding.screen.devPreviewUnlocked")}</span>
              <Button size="sm" variant="outline" onClick={() => setDevProPreview(false)}>
                {t("branding.screen.lockAgain")}
              </Button>
            </div>
          )}

          <Tabs value={tab} onValueChange={(value) => setTab(value as TabId)}>
            <div className="scrollbar-soft overflow-x-auto pb-1">
              <TabsList aria-label={t("branding.screen.tabsLabel")}>
                {TABS.map(({ id }) => (
                  <TabsTrigger key={id} value={id}>
                    {t(`branding.tabs.${id}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            {TABS.map(({ id, Panel }) => (
              // Panels stay mounted so what was typed survives switching tabs;
              // only the visible one renders its preview.
              <TabsContent key={id} value={id} keepMounted className="mt-4">
                <Panel
                  active={tab === id}
                  pro={pro}
                  applyToDocument={applyToDocument}
                  createDocument={createDocument}
                />
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </ToolPageContainer>
    </div>
  );
}
