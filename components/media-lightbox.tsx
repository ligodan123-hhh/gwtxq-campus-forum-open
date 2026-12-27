"use client";

import {
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
} from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";

type MediaLightboxProps = {
  activeIndex: number | null;
  itemCount: number;
  onClose: () => void;
  onShow: (index: number) => void;
  children: ReactNode;
};

export function MediaLightbox({
  activeIndex,
  itemCount,
  onClose,
  onShow,
  children,
}: MediaLightboxProps) {
  const touchStartRef = useRef<number | null>(null);
  const open = activeIndex !== null;
  usePageScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!open || activeIndex === null || typeof document === "undefined") return null;

  const closeFromBackdrop = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.target === event.currentTarget) onClose();
  };
  const handleTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    touchStartRef.current = event.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (start === null || itemCount <= 1) return;
    const end = event.changedTouches[0]?.clientX ?? start;
    if (Math.abs(end - start) <= 48) return;
    event.preventDefault();
    event.stopPropagation();
    onShow(activeIndex + (end < start ? 1 : -1));
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="查看图片"
      className="fixed inset-0 z-[100] flex items-center justify-center overscroll-none bg-black/90 p-4"
      onClick={closeFromBackdrop}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <button
        type="button"
        aria-label="关闭图片"
        autoFocus
        className="absolute right-4 top-[calc(env(safe-area-inset-top)+1rem)] z-10 flex size-11 items-center justify-center rounded-full bg-white/12 text-white"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }}
      >
        <X className="size-5" />
      </button>
      {itemCount > 1 ? (
        <>
          <button
            type="button"
            aria-label="上一张图片"
            className="absolute left-3 z-10 flex size-11 items-center justify-center rounded-full bg-white/12 text-white"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onShow(activeIndex - 1);
            }}
          >
            <ChevronLeft className="size-6" />
          </button>
          <button
            type="button"
            aria-label="下一张图片"
            className="absolute right-3 z-10 flex size-11 items-center justify-center rounded-full bg-white/12 text-white"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onShow(activeIndex + 1);
            }}
          >
            <ChevronRight className="size-6" />
          </button>
        </>
      ) : null}
      <div
        data-media-lightbox-content="true"
        className="flex max-h-full max-w-full items-center justify-center"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {children}
      </div>
      <span className="pointer-events-none absolute bottom-[calc(env(safe-area-inset-bottom)+1rem)] rounded-full bg-black/45 px-3 py-1 text-sm text-white">
        {activeIndex + 1} / {itemCount}
      </span>
    </div>,
    document.body,
  );
}
