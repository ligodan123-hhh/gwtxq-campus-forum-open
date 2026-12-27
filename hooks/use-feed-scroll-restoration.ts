"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { clearFeedReturnPosition, readFeedReturnPosition } from "@/lib/post-routes";

export function useFeedScrollRestoration(itemSignature: string) {
  const pathname = usePathname();

  useEffect(() => {
    const stored = readFeedReturnPosition();
    if (!stored) return;

    const currentHref = `${window.location.pathname}${window.location.search}`;
    if (stored.href !== currentHref) return;

    const previousScrollRestoration = history.scrollRestoration;
    history.scrollRestoration = "manual";
    let frame = 0;
    let restored = false;
    const restore = () => {
      const escapedId = globalThis.CSS?.escape
        ? globalThis.CSS.escape(stored.detailId)
        : stored.detailId.replace(/["\\]/g, "\\$&");
      const anchor = document.querySelector<HTMLElement>(
        `[data-feed-item-id="${escapedId}"]`,
      );
      if (anchor && stored.anchorOffset !== null) {
        const nextTop =
          window.scrollY +
          anchor.getBoundingClientRect().top -
          stored.anchorOffset;
        window.scrollTo({ top: Math.max(0, nextTop), behavior: "auto" });
        restored = true;
        return;
      }
      window.scrollTo({ top: stored.scrollY, behavior: "auto" });
      restored = Math.abs(window.scrollY - stored.scrollY) <= 4;
    };
    const timers = [0, 80, 240, 520, 900].map((delay, index) =>
      window.setTimeout(() => {
        frame = window.requestAnimationFrame(restore);
        if (index === 4 || restored) {
          timers.forEach((timer) => window.clearTimeout(timer));
          clearFeedReturnPosition();
          history.scrollRestoration = previousScrollRestoration;
        }
      }, delay),
    );

    const cancel = () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      window.cancelAnimationFrame(frame);
      clearFeedReturnPosition();
      history.scrollRestoration = previousScrollRestoration;
    };
    const userEvents = ["touchstart", "wheel", "pointerdown"] as const;
    userEvents.forEach((event) =>
      window.addEventListener(event, cancel, { once: true, passive: true }),
    );

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      window.cancelAnimationFrame(frame);
      history.scrollRestoration = previousScrollRestoration;
      userEvents.forEach((event) => window.removeEventListener(event, cancel));
    };
  }, [itemSignature, pathname]);
}
