"use client";

import type { MouseEvent, ReactNode } from "react";

import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";

export function PostOverlayShell({ children }: { children: ReactNode }) {
  usePageScrollLock(true);

  function leaveOverlay(event: MouseEvent<HTMLDivElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest<HTMLAnchorElement>("a[href]");
    if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) {
      return;
    }
    const destination = new URL(anchor.href, window.location.href);
    if (
      destination.origin !== window.location.origin ||
      destination.pathname.startsWith("/posts/")
    ) {
      return;
    }

    // A parallel-route modal keeps its previous slot during soft navigation.
    // Leaving the detail context with a document navigation guarantees the
    // overlay is removed without a catch-all route that turns unknown URLs 200.
    event.preventDefault();
    window.location.assign(destination.href);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="帖子详情"
      data-post-overlay-shell
      className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-background"
      onClickCapture={leaveOverlay}
    >
      {children}
    </div>
  );
}
