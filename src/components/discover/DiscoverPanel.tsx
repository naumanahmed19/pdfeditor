import { memo } from "react";
import {
  Laptop,
  ArrowUpRight,
  Chrome,
  Coffee,
  Compass,
  Download,
  Megaphone,
  Monitor,
  Sparkles,
  X,
} from "lucide-react";
import { useAppSelector, shallowEqual } from "../../store";
import { Button } from "../ui/button";
import { Tip } from "../ui/tooltip";
import { useTranslation } from "../../i18n";
import { isTauri, openExternal } from "../../lib/tauri";
import {
  CHROME_EXTENSION_URL,
  DONATE_URL,
  DOWNLOAD_PAGE_URL,
  isChromeExtension,
  LINUX_DOWNLOAD_URL,
  MAC_APP_STORE_URL,
  NEWS,
  PROMO,
  WINDOWS_DOWNLOAD_URL,
} from "../../lib/discover";

const NEW_FOR_MS = 30 * 24 * 60 * 60 * 1000;

export const DiscoverPanel = memo(DiscoverPanelImpl);

function DiscoverPanelImpl() {
  const { t, i18n } = useTranslation();
  const app = useAppSelector(
    (s) => ({
      discoverOpen: s.discoverOpen,
      setDiscoverOpen: s.setDiscoverOpen,
    }),
    shallowEqual,
  );

  if (isTauri || !app.discoverOpen) return null;

  const dateFmt = new Intl.DateTimeFormat(i18n.language, {
    month: "short",
    day: "numeric",
  });

  const versions = [
    { key: "windows", icon: Monitor, url: WINDOWS_DOWNLOAD_URL },
    { key: "mac", icon: Laptop, url: MAC_APP_STORE_URL },
    { key: "linux", icon: Monitor, url: LINUX_DOWNLOAD_URL },
    ...(isChromeExtension
      ? []
      : [{ key: "chrome", icon: Chrome, url: CHROME_EXTENSION_URL }]),
  ] as const;

  return (
    <aside
      aria-label={t("discover.title")}
      className="fixed inset-y-0 right-0 top-[42px] z-50 flex w-[340px] max-w-[88vw] shrink-0 flex-col border-l border-sidebar-border bg-sidebar shadow-xl lg:static lg:top-0 lg:z-auto lg:max-w-none lg:border-t lg:shadow-none"
    >
      <div className="flex items-center gap-2 border-b border-sidebar-border px-4 py-2.5">
        <Compass className="h-4 w-4" />
        <span className="text-sm font-semibold">{t("discover.title")}</span>
        <Button
          size="sm"
          className="ml-auto h-7 gap-1.5 bg-[#FFDD00] px-2.5 text-xs font-semibold text-black hover:bg-[#FFDD00]/85"
          onClick={() => void openExternal(DONATE_URL)}
        >
          <Coffee className="h-3.5 w-3.5" />
          {t("discover.coffee.button")}
        </Button>
        <Tip label={t("discover.close")}>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            aria-label={t("discover.close")}
            onClick={() => app.setDiscoverOpen(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </Tip>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {/* News */}
        <section>
          <h2 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Megaphone className="h-3.5 w-3.5" />
            {t("discover.news.title")}
          </h2>
          <ol className="space-y-1">
            {NEWS.map((item, i) => {
              const date = new Date(item.date);
              const isNew = i === 0 && Date.now() - date.getTime() < NEW_FOR_MS;
              const body = (
                <>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <time dateTime={item.date}>{dateFmt.format(date)}</time>
                    {isNew && (
                      <span className="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary">
                        {t("discover.news.new")}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-sm font-medium leading-snug">{item.title}</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {item.body}
                  </p>
                </>
              );
              return (
                <li key={item.id}>
                  {item.url ? (
                    <button
                      type="button"
                      className="w-full rounded-md px-2 py-2 text-left hover:bg-sidebar-accent"
                      onClick={() => void openExternal(item.url!)}
                    >
                      {body}
                    </button>
                  ) : (
                    <div className="px-2 py-2">{body}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        {/* Promo slot */}
        <section className="rounded-lg border border-sidebar-border bg-background p-3.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              {PROMO.title}
            </span>
            <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
              {t("discover.promo.label")}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{PROMO.body}</p>
          <Button
            size="sm"
            className="mt-3 h-8 w-full gap-1.5"
            onClick={() => void openExternal(PROMO.url)}
          >
            <Download className="h-3.5 w-3.5" />
            {PROMO.cta}
          </Button>
        </section>

        {/* Other versions */}
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("discover.versions.title")}
          </h2>
          <ul className="space-y-0.5">
            {versions.map(({ key, icon: Icon, url }) => (
              <li key={key}>
                <button
                  type="button"
                  className="group flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-sidebar-accent"
                  onClick={() => void openExternal(url)}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-sidebar-border bg-background">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      {t(`discover.versions.${key}.name`)}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t(`discover.versions.${key}.detail`)}
                    </span>
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="mt-1 px-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={() => void openExternal(DOWNLOAD_PAGE_URL)}
          >
            {t("discover.versions.all")}
          </button>
        </section>

        {/* Donation */}
        <section className="rounded-lg border border-[#FFDD00]/60 bg-[#FFDD00]/10 p-3.5">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Coffee className="h-4 w-4" />
            {t("discover.coffee.title")}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {t("discover.coffee.body")}
          </p>
          <Button
            size="sm"
            className="mt-3 h-8 w-full gap-1.5 bg-[#FFDD00] font-semibold text-black hover:bg-[#FFDD00]/85"
            onClick={() => void openExternal(DONATE_URL)}
          >
            <Coffee className="h-3.5 w-3.5" />
            {t("discover.coffee.cta")}
          </Button>
        </section>
      </div>
    </aside>
  );
}
