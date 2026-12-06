import { useEffect, useLayoutEffect, useRef } from "react";
import type { Screen } from "../../types";
import { searchForScreen, toolFromSearch } from "../../lib/toolDeepLink";
import type { ToolScreen } from "./toolRegistry";

/**
 * Open the tool named by `?tool=` on startup, and keep that parameter in step
 * with the screen afterwards so a tool's URL can be copied and shared.
 *
 * Session restore reopens the last document, which switches to the viewer, so
 * the requested tool is applied once more after restore finishes. The URL is
 * only rewritten from then on, so restore cannot erase the request first.
 */
export function useToolDeepLink(
  screen: Screen,
  setScreen: (screen: Screen) => void,
  sessionRestoring: boolean,
) {
  const pending = useRef<ToolScreen | null>(
    typeof window === "undefined" ? null : toolFromSearch(window.location.search),
  );

  // Show the requested tool from the first paint, before restore completes.
  useLayoutEffect(() => {
    if (pending.current) setScreen(pending.current);
    // Only on mount: later changes are the user's own navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (sessionRestoring) return;
    const requested = pending.current;
    if (requested) {
      pending.current = null;
      if (screen !== requested) {
        setScreen(requested);
        return;
      }
    }
    try {
      const { pathname, search, hash } = window.location;
      const next = searchForScreen(search, screen);
      if (next !== search) {
        window.history.replaceState(window.history.state, "", `${pathname}${next}${hash}`);
      }
    } catch {
      /* some embedded contexts refuse history changes; the link still worked */
    }
  }, [screen, sessionRestoring, setScreen]);
}
