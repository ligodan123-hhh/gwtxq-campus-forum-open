"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type MobileStickyActionTone = "neutral" | "ready" | "success" | "error";

export function MobileStickyAction({
  message,
  tone = "neutral",
  children,
  className,
}: {
  message: string;
  tone?: MobileStickyActionTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <>
      <div className="h-[92px] sm:hidden" aria-hidden="true" />
      <div
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+.75rem)] pt-2.5 shadow-[0_-10px_30px_rgba(15,23,42,.08)] sm:hidden",
          className,
        )}
        data-testid="mobile-sticky-action"
      >
        <div className="mx-auto flex w-full max-w-[520px] items-center gap-3">
          <p
            className={cn(
              "min-w-0 flex-1 text-xs font-semibold leading-5 text-muted-foreground [overflow-wrap:anywhere]",
              tone === "ready" && "text-primary",
              tone === "success" && "text-emerald-700 dark:text-emerald-300",
              tone === "error" && "text-destructive",
            )}
            role={tone === "error" ? "alert" : "status"}
            aria-live={tone === "error" ? "assertive" : "polite"}
          >
            {message}
          </p>
          <div className="shrink-0">{children}</div>
        </div>
      </div>
    </>
  );
}
