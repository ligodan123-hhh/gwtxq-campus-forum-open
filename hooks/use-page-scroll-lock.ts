"use client";

import { useEffect } from "react";

type PageScrollSnapshot = {
  scrollX: number;
  scrollY: number;
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  bodyOverflow: string;
  bodyOverscrollBehavior: string;
  bodyPosition: string;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  bodyWidth: string;
  bodyPaddingRight: string;
  lockMarker: string | undefined;
};

const activeLocks = new Set<symbol>();
let snapshot: PageScrollSnapshot | null = null;

function lockPage() {
  const html = document.documentElement;
  const body = document.body;
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);
  const computedPaddingRight = Number.parseFloat(
    window.getComputedStyle(body).paddingRight,
  ) || 0;

  snapshot = {
    scrollX,
    scrollY,
    htmlOverflow: html.style.overflow,
    htmlOverscrollBehavior: html.style.overscrollBehavior,
    bodyOverflow: body.style.overflow,
    bodyOverscrollBehavior: body.style.overscrollBehavior,
    bodyPosition: body.style.position,
    bodyTop: body.style.top,
    bodyLeft: body.style.left,
    bodyRight: body.style.right,
    bodyWidth: body.style.width,
    bodyPaddingRight: body.style.paddingRight,
    lockMarker: html.dataset.pageScrollLocked,
  };

  html.dataset.pageScrollLocked = "true";
  html.style.overflow = "hidden";
  html.style.overscrollBehavior = "none";
  body.style.overflow = "hidden";
  body.style.overscrollBehavior = "none";
  body.style.position = "fixed";
  body.style.top = `${-scrollY}px`;
  body.style.left = `${-scrollX}px`;
  body.style.right = "0";
  body.style.width = "100%";
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${computedPaddingRight + scrollbarWidth}px`;
  }
}

function unlockPage() {
  if (!snapshot) return;
  const html = document.documentElement;
  const body = document.body;
  const previous = snapshot;
  snapshot = null;

  html.style.overflow = previous.htmlOverflow;
  html.style.overscrollBehavior = previous.htmlOverscrollBehavior;
  body.style.overflow = previous.bodyOverflow;
  body.style.overscrollBehavior = previous.bodyOverscrollBehavior;
  body.style.position = previous.bodyPosition;
  body.style.top = previous.bodyTop;
  body.style.left = previous.bodyLeft;
  body.style.right = previous.bodyRight;
  body.style.width = previous.bodyWidth;
  body.style.paddingRight = previous.bodyPaddingRight;
  if (previous.lockMarker === undefined) {
    delete html.dataset.pageScrollLocked;
  } else {
    html.dataset.pageScrollLocked = previous.lockMarker;
  }
  window.scrollTo(previous.scrollX, previous.scrollY);
}

/**
 * Locks the document behind a modal while allowing nested overlays to close in
 * any order. Only the final active overlay restores the original page styles
 * and exact scroll position.
 */
export function usePageScrollLock(open: boolean) {
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const token = Symbol("page-scroll-lock");
    if (activeLocks.size === 0) lockPage();
    activeLocks.add(token);

    return () => {
      activeLocks.delete(token);
      if (activeLocks.size === 0) unlockPage();
    };
  }, [open]);
}
