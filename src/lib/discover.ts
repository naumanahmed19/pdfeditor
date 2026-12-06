/**
 * Content for the Discover panel (web + Chrome extension). Kept as plain data
 * so links, news and the promo slot can change without touching the UI.
 *
 * TODO(owner): confirm CHROME_EXTENSION_URL before release — it is a
 * placeholder until the Chrome Web Store listing URL is known.
 */
import { MAC_APP_STORE_URL } from "../components/layout/AboutModal";

export const DONATE_URL = "https://buymeacoffee.com/sohail.ahm";
export const DOWNLOAD_PAGE_URL = "https://pickpdf.app/download/";
export const WINDOWS_DOWNLOAD_URL =
  "https://github.com/naumanahmed19/pdfeditor/releases/latest";
export const LINUX_DOWNLOAD_URL =
  "https://github.com/naumanahmed19/pdfeditor/releases/latest";
export const CHROME_EXTENSION_URL = "https://pickpdf.app/download/#get";
export { MAC_APP_STORE_URL };

/** True inside the packaged Chrome extension (not the website). */
export const isChromeExtension =
  typeof location !== "undefined" && location.protocol === "chrome-extension:";

export interface NewsItem {
  id: string;
  /** ISO date, shown localized. */
  date: string;
  title: string;
  body: string;
  url?: string;
}

/** Newest first. The top item gets a "New" badge until it is 30 days old. */
export const NEWS: NewsItem[] = [
  {
    id: "2026-12-i18n",
    date: "2026-12-05",
    title: "PickPDF now speaks 10 languages",
    body: "Editing, forms, dialogs and commands are translated. Pick yours in Settings.",
  },
  {
    id: "2026-11-tools",
    date: "2026-11-28",
    title: "New: JPG export, rotate, page numbers and unlock",
    body: "Four standalone tools, all running privately in your browser.",
  },
  {
    id: "2026-11-text",
    date: "2026-11-20",
    title: "Unified text editing",
    body: "Edit existing text and add new text with the same tool, keeping the original fonts.",
  },
];

export interface Promo {
  title: string;
  body: string;
  cta: string;
  url: string;
}

/** House promo slot. Swap for a sponsor when one exists. */
export const PROMO: Promo = {
  title: "Faster as a desktop app",
  body: "Open PDFs straight from your file manager, work fully offline and skip the browser tab.",
  cta: "Get the desktop app",
  url: DOWNLOAD_PAGE_URL,
};
