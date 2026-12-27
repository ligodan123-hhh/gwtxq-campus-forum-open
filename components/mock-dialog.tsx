"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";

type MockDialogProps = {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  actions?: ReactNode;
  variant?: "notice" | "confirm";
  onClose: () => void;
};

export function MockDialog({
  open,
  title,
  description,
  children,
  actions,
  variant,
  onClose,
}: MockDialogProps) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  usePageScrollLock(open && mounted);

  useEffect(() => setMounted(true), []);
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
    const frame = window.requestAnimationFrame(() => {
      const first = panelRef.current?.querySelector<HTMLElement>(focusableSelector);
      (first ?? panelRef.current)?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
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
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus({ preventScroll: true });
    };
  }, [mounted, open]);

  if (!open || !mounted) return null;

  const resolvedVariant = variant ?? (actions !== undefined ? "confirm" : "notice");

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center overscroll-none bg-foreground/24 px-4 py-5 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        data-testid="mock-dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mock-dialog-title"
        className="frosted-sheet max-h-[calc(100dvh-2.5rem)] w-full max-w-[360px] overflow-y-auto overscroll-contain rounded-[22px] p-5 shadow-xl [-webkit-overflow-scrolling:touch]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="mock-dialog-title" className="break-words text-[17px] font-bold leading-6">
              {title}
            </h2>
            {description ? (
              <p className="mt-2 text-[14px] leading-[22px] text-muted-foreground">{description}</p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="关闭弹窗"
            className="shrink-0 -mr-1 -mt-1"
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </div>

        {children ? <div className="mt-4">{children}</div> : null}

        {actions !== null ? (
          <div className="mt-5 flex justify-end gap-2">
            {actions !== undefined ? actions : resolvedVariant === "notice" ? (
              <Button type="button" size="sm" onClick={onClose}>
                知道了
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
