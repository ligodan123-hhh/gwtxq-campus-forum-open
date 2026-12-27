import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Dimensions, type AppStateStatus } from "react-native";

/**
 * Remount boundary for system font-scale changes.
 *
 * `plugins/with-font-scale-config.js` keeps `fontScale` in the MainActivity
 * `configChanges` list so changing the system text size does not recreate the
 * activity (and throw away the user's navigation stack). The cost is that
 * Fabric keeps every text paragraph measured with the previous font metrics:
 * Android only calls `ReactSurface.view.requestLayout()`, the shadow nodes are
 * not marked dirty, and glyphs rendered at the new scale overflow the old
 * layout boxes — the clipping bug reproduced on the QA device.
 *
 * Remounting only the navigator subtree gives it fresh shadow nodes and a full
 * measure pass with the new metrics. Auth, theme and the query cache live above
 * this boundary and survive; the navigator restores its route from the state
 * captured by `NavigationContainer.onStateChange`.
 */
const FONT_SCALE_EPSILON = 0.005;

export function FontScaleBoundary({ children }: { children: ReactNode }) {
  const scaleRef = useRef(Dimensions.get("window").fontScale);
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    // Android delivers the new configuration while the app is stopped (the user
    // just came back from Settings), so the remount usually happens off-screen.
    const syncFontScale = (next: number) => {
      if (!Number.isFinite(next) || Math.abs(next - scaleRef.current) < FONT_SCALE_EPSILON) return;
      scaleRef.current = next;
      setEpoch((current) => current + 1);
    };

    const dimensionSubscription = Dimensions.addEventListener("change", ({ window }) => {
      syncFontScale(window.fontScale);
    });
    const appStateSubscription = AppState.addEventListener("change", (state: AppStateStatus) => {
      // Fallback for devices that drop the configuration change while stopped.
      if (state === "active") syncFontScale(Dimensions.get("window").fontScale);
    });

    return () => {
      dimensionSubscription.remove();
      appStateSubscription.remove();
    };
  }, []);

  return <Fragment key={epoch}>{children}</Fragment>;
}
