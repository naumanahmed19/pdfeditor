import { useEffect, useState } from "react";
import { ExternalLink, RefreshCw, X } from "lucide-react";
import packageInfo from "../../../package.json";
import { isTauri, isTauriAndroid, isTauriMobile, openExternal } from "../../lib/tauri";
import { isAppUpdaterEnabled, requestAppUpdateCheck } from "../../lib/updater";
import { Button } from "../ui/button";
import { BrandLogo } from "./BrandLogo";
import { useTranslation } from "../../i18n";

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Public listing for the macOS build. */
export const MAC_APP_STORE_URL =
  "https://apps.apple.com/us/app/pickpdf/id6792760089?mt=12";
const PRIVACY_POLICY_URL = "https://pickpdf.app/privacy";

export function AboutModal({ open, onClose }: Props) {
  const { t } = useTranslation();
  const [version, setVersion] = useState(packageInfo.version);

  useEffect(() => {
    if (!open || !isTauri) return;
    void import("@tauri-apps/api/app")
      .then(({ getVersion }) => getVersion())
      .then(setVersion)
      .catch((error) => console.error("Could not read app version", error));
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border bg-card p-6 text-center shadow-shell"
        role="dialog"
        aria-modal="true"
        aria-label={t("dialogs.about.label")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 -mt-2 h-7 w-7"
            aria-label={t("dialogs.about.close")}
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <BrandLogo variant="asset" className="mx-auto mt-1 h-32 w-48" />

        <p className="text-xs text-muted-foreground">
          {t(
            isTauriMobile
              ? "dialogs.about.versionMobile"
              : isTauri
                ? "dialogs.about.versionDesktop"
                : "dialogs.about.versionWeb",
            { version },
          )}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {isAppUpdaterEnabled() && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                requestAppUpdateCheck();
                onClose();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("dialogs.about.checkForUpdates")}
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => void openExternal(isTauriAndroid ? PRIVACY_POLICY_URL : MAC_APP_STORE_URL)}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {isTauriAndroid ? t("dialogs.about.privacyPolicy") : "Mac App Store"}
          </Button>
        </div>

        <p className="px-2 pt-3 text-sm text-muted-foreground">{t("dialogs.about.tagline")}</p>

        <p className="pt-6 text-[11px] leading-relaxed text-muted-foreground">
          {t("dialogs.about.copyright", { year: new Date().getFullYear() })}
        </p>
      </div>
    </div>
  );
}
