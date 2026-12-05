import { useSyncExternalStore } from "react";

/**
 * The single "is Pro unlocked?" check.
 *
 * Paid store builds are the Pro version: the store purchase is the licence, so
 * there is no key to enter and nothing to phone home to. Every other build is
 * the free tier until licence keys exist; a second source can be added to
 * `resolveProSource` without touching any caller.
 */
export type ProSource = "store" | "dev-preview";

const PAID_CHANNELS: ReadonlySet<string> = new Set([
  "mac-app-store",
  "microsoft-store",
]);

/** Development-only switch for trying Pro tools in a free build. */
const DEV_PREVIEW_KEY = "pickpdf.devProPreview";

export function resolveProSource(
  env: { channel?: string; dev: boolean },
  devPreview: boolean,
): ProSource | null {
  if (env.channel && PAID_CHANNELS.has(env.channel)) return "store";
  // The preview switch is ignored outside development, so a production free
  // build cannot be unlocked from the browser console.
  if (env.dev && devPreview) return "dev-preview";
  return null;
}

const buildEnv = {
  channel: import.meta.env.VITE_DISTRIBUTION_CHANNEL as string | undefined,
  dev: import.meta.env.DEV,
};

function readDevPreview(): boolean {
  if (!buildEnv.dev) return false;
  try {
    return globalThis.localStorage?.getItem(DEV_PREVIEW_KEY) === "1";
  } catch {
    return false;
  }
}

let devPreview = readDevPreview();
const listeners = new Set<() => void>();

export function proSource(): ProSource | null {
  return resolveProSource(buildEnv, devPreview);
}

export function hasPro(): boolean {
  return proSource() !== null;
}

/** True only in development builds, where the preview switch is offered. */
export const canPreviewPro = buildEnv.dev;

export function setDevProPreview(on: boolean): void {
  if (!buildEnv.dev || devPreview === on) return;
  devPreview = on;
  try {
    if (on) globalThis.localStorage?.setItem(DEV_PREVIEW_KEY, "1");
    else globalThis.localStorage?.removeItem(DEV_PREVIEW_KEY);
  } catch {
    // Storage can be unavailable (private mode); the in-memory switch still works.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProSource(): ProSource | null {
  return useSyncExternalStore(subscribe, proSource, proSource);
}
