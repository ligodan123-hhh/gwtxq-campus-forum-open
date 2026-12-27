import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Global feed layout (2.0 W7).
 *
 * Three layouts share ONE user preference so switching on the home feed flips
 * every list surface (home, circle detail, feature lists, my wall, public
 * profile) instead of asking the user to choose per page.
 *
 *   comfortable → single-column large card, big media, slow read (default, parity with Web)
 *   waterfall   → two-column image-first
 *   dense       → X-style text list with small thumbnails
 *
 * Persisted to AsyncStorage; the legacy W1 key `app:home:feedLayout:v1` is
 * migrated once on first read.
 */

export type FeedLayout = "comfortable" | "waterfall" | "dense";

export const FEED_LAYOUT_KEY = "campus.feed.layout.v1";
const LEGACY_FEED_LAYOUT_KEY = "app:home:feedLayout:v1";
const DEFAULT_RESET_KEY = "campus.feed.layout.default269";

const VALID: readonly FeedLayout[] = ["comfortable", "waterfall", "dense"];

function parseLayout(raw: string | null): FeedLayout {
  if (raw && (VALID as readonly string[]).includes(raw)) return raw as FeedLayout;
  return "comfortable";
}

type FeedLayoutValue = {
  layout: FeedLayout;
  setLayout: (next: FeedLayout) => void;
};

const FeedLayoutContext = createContext<FeedLayoutValue | null>(null);

export function FeedLayoutProvider({ children }: { children: ReactNode }) {
  const [layout, setLayoutState] = useState<FeedLayout>("comfortable");

  useEffect(() => {
    let alive = true;
    (async () => {
      // 2.6.9: Web parity makes comfortable the default; reset the old auto-written
      // waterfall default once so existing installs land on the comfortable flow.
      const resetDone = await AsyncStorage.getItem(DEFAULT_RESET_KEY).catch(() => null);
      if (!resetDone) {
        await AsyncStorage.setItem(FEED_LAYOUT_KEY, "comfortable").catch(() => {});
        await AsyncStorage.setItem(DEFAULT_RESET_KEY, "1").catch(() => {});
        if (alive) setLayoutState("comfortable");
        return;
      }
      const primary = await AsyncStorage.getItem(FEED_LAYOUT_KEY).catch(() => null);
      if (primary) {
        if (alive) setLayoutState(parseLayout(primary));
        return;
      }
      // Migrate the W1 home-only key once.
      const legacy = await AsyncStorage.getItem(LEGACY_FEED_LAYOUT_KEY).catch(() => null);
      if (!alive) return;
      const next = parseLayout(legacy);
      setLayoutState(next);
      void AsyncStorage.setItem(FEED_LAYOUT_KEY, next).catch(() => {});
    })();
    return () => {
      alive = false;
    };
  }, []);

  const setLayout = (next: FeedLayout) => {
    setLayoutState(next);
    void AsyncStorage.setItem(FEED_LAYOUT_KEY, next).catch(() => {});
  };

  const value = useMemo<FeedLayoutValue>(() => ({ layout, setLayout }), [layout]);

  return <FeedLayoutContext.Provider value={value}>{children}</FeedLayoutContext.Provider>;
}

export function useFeedLayout(): FeedLayoutValue {
  const ctx = useContext(FeedLayoutContext);
  if (!ctx) throw new Error("useFeedLayout must be used inside <FeedLayoutProvider>");
  return ctx;
}
