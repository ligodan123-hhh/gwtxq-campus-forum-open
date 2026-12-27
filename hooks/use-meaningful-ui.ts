"use client";

import { useEffect } from "react";

export const MEANINGFUL_UI_EVENT = "gdufs:meaningful-ui";

/** Reports when route data—not only its shell—is ready to paint. */
export function useMeaningfulUi(ready: boolean, route: string) {
  useEffect(() => {
    if (!ready) return;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        window.dispatchEvent(
          new CustomEvent(MEANINGFUL_UI_EVENT, { detail: { route } }),
        );
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [ready, route]);
}
