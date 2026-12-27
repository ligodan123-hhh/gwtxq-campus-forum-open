"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";
import { cn } from "@/lib/utils";

type MockSheetProps = {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  surface?: "frosted" | "solid";
  size?: "default" | "full";
};

export function MockSheet({
  open,
  title,
  description,
  children,
  footer,
  onClose,
  surface = "frosted",
  size = "default",
}: MockSheetProps) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  usePageScrollLock(open && mounted);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || !mounted) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const focusableSelector = [
      "button:not([disabled])",
      "a[href]",
      "input:not([disabled]):not([type='hidden'])",
      "select:not([disabled])",
      "textarea:not([disabled])",
      "[tabindex]:not([tabindex='-1'])",
    ].join(",");
    const focusFrame = window.requestAnimationFrame(() => {
      const first =
        panelRef.current?.querySelector<HTMLElement>(focusableSelector);
      (first ?? panelRef.current)?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [],
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) {
        event.preventDefault();
        panelRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus({ preventScroll: true });
    };
  }, [mounted, open]);

  if (!open || !mounted) {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/35 px-0"
      data-testid="mock-sheet-backdrop"
      onClick={onClose}
    >
      <section
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mock-sheet-title"
        data-testid="mock-sheet-panel"
        className={cn(
          "flex w-full max-w-[520px] flex-col overflow-hidden rounded-t-[30px]",
          surface === "frosted"
            ? "frosted-sheet"
            : "border border-border/70 bg-background shadow-[0_-18px_48px_rgba(15,23,42,0.18)]",
          size === "full"
            ? "h-[calc(100dvh-.5rem)] max-h-[calc(100dvh-.5rem)] pb-[env(safe-area-inset-bottom)] sm:h-[min(820px,calc(100dvh-2rem))] sm:max-h-[calc(100dvh-2rem)] sm:rounded-t-[24px]"
            : "max-h-[86vh] pb-[env(safe-area-inset-bottom)]",
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-4 h-1.5 w-16 rounded-full bg-muted" />
        <div className="flex min-w-0 items-start justify-between gap-4 border-b border-border/70 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <h2 id="mock-sheet-title" className="break-words text-[22px] font-black leading-7">
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="关闭面板"
            className="size-11 shrink-0 rounded-full bg-secondary/60"
            onClick={onClose}
          >
            <X className="size-5" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 [-webkit-overflow-scrolling:touch]">{children}</div>

        {footer ? (
          <div className="shrink-0 border-t border-border/70 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
            {footer}
          </div>
        ) : null}
      </section>
    </div>,
    document.body,
  );
}
