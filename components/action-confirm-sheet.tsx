"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";
import { cn } from "@/lib/utils";

export type ActionConfirmAccent = "teal" | "blue" | "gold" | "coral" | "mint" | "ink";

const accentBarClass: Record<ActionConfirmAccent, string> = {
  teal: "from-[var(--tint-teal)]",
  blue: "from-[var(--tint-blue)]",
  gold: "from-[var(--tint-gold)]",
  coral: "from-[var(--tint-coral)]",
  mint: "from-[var(--tint-mint)]",
  ink: "from-[var(--tint-ink)]",
};

const accentIconClass: Record<ActionConfirmAccent, string> = {
  teal: "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border-[var(--tint-teal-border)]",
  blue: "bg-[var(--tint-blue)] text-[#1f63ad] border-[var(--tint-blue-border)]",
  gold: "bg-[var(--tint-gold)] text-[#b8861f] border-[var(--tint-gold-border)]",
  coral: "bg-[var(--tint-coral)] text-[#c75847] border-[var(--tint-coral-border)]",
  mint: "bg-[var(--tint-mint)] text-[#2e8f75] border-[var(--tint-mint-border)]",
  ink: "bg-[var(--tint-ink)] text-foreground/70 border-[var(--tint-ink-border)]",
};

const accentButtonClass: Record<ActionConfirmAccent, string> = {
  teal: "bg-primary hover:bg-primary/90",
  blue: "bg-[#1f63ad] hover:bg-[#1a5494]",
  gold: "bg-[#b8861f] hover:bg-[#9d721a]",
  coral: "bg-[#c75847] hover:bg-[#a9493b]",
  mint: "bg-[#2e8f75] hover:bg-[#26795f]",
  ink: "bg-foreground text-background hover:bg-foreground/90",
};

export type ActionConfirmSummary = {
  label: string;
  value: string;
};

export type ActionConfirmSheetProps = {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  /** 主题色，按功能圈场景区分 */
  accent?: ActionConfirmAccent;
  /** 场景图标 */
  icon?: ReactNode;
  /** 确认按钮文案，默认「确认」 */
  confirmLabel?: string;
  /** 取消按钮文案，默认「取消」 */
  cancelLabel?: string;
  /** 操作摘要条目，展示在标题下方，让用户看清自己在做什么 */
  summary?: ActionConfirmSummary[];
  /** 确认中状态（禁用按钮 + 显示 loading） */
  loading?: boolean;
  /** 确认按钮是否危险色 */
  destructive?: boolean;
  /** 底部额外提示 */
  footnote?: string;
};

export function ActionConfirmSheet({
  open,
  onClose,
  onConfirm,
  title,
  description,
  accent = "ink",
  icon,
  confirmLabel = "确认",
  cancelLabel = "取消",
  summary,
  loading = false,
  destructive = false,
  footnote,
}: ActionConfirmSheetProps) {
  const [mounted, setMounted] = useState(false);
  const confirmRef = useRef<HTMLButtonElement | null>(null);
  usePageScrollLock(open && mounted);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const previousActive = document.activeElement as HTMLElement | null;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "Enter" && !loading) {
        event.preventDefault();
        onConfirm();
      }
    };
    window.addEventListener("keydown", handleKey);
    const timer = window.setTimeout(() => confirmRef.current?.focus(), 80);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.clearTimeout(timer);
      previousActive?.focus?.();
    };
  }, [open, loading, onClose, onConfirm]);

  if (!open || !mounted) return null;

  const iconClass = accentIconClass[accent] ?? accentIconClass.ink;
  const barClass = accentBarClass[accent] ?? accentBarClass.ink;
  const buttonClass = destructive
    ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
    : accentButtonClass[accent] ?? accentButtonClass.ink;

  return createPortal(
    <div
      className="dialog-overlay fixed inset-0 z-[95] flex items-center justify-center overscroll-none bg-foreground/30 px-4 py-6 backdrop-blur-[3px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        data-testid="action-confirm-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="action-confirm-title"
        className="dialog-panel frosted-sheet relative max-h-[calc(100dvh-3rem)] w-full max-w-[380px] overflow-y-auto overscroll-contain rounded-[22px] shadow-xl [-webkit-overflow-scrolling:touch]"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          aria-hidden
          className={cn(
            "absolute inset-x-0 top-0 h-1.5 bg-gradient-to-b to-transparent",
            barClass,
          )}
        />
        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="absolute right-1.5 top-1.5 flex size-11 items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        >
          <X className="size-4" />
        </button>

        <div className="px-5 pb-5 pt-6">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-[14px] border",
                iconClass,
              )}
            >
              {icon ?? <CheckCircle2 className="size-6" />}
            </span>
            <div className="min-w-0 flex-1 pr-6">
              <h2
                id="action-confirm-title"
                className="break-words text-[16px] font-bold leading-6 text-foreground"
              >
                {title}
              </h2>
              {description ? (
                <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground">
                  {description}
                </p>
              ) : null}
            </div>
          </div>

          {summary && summary.length > 0 ? (
            <dl className="mt-4 space-y-1.5 rounded-[14px] border border-border/50 bg-secondary/35 p-3">
              {summary.map((item, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between gap-3 text-[12.5px]"
                >
                  <dt className="shrink-0 text-muted-foreground">{item.label}</dt>
                  <dd className="min-w-0 truncate text-right font-semibold text-foreground">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          {footnote ? (
            <p className="mt-3 text-[11px] leading-4 text-muted-foreground">
              {footnote}
            </p>
          ) : null}

          <div className="mt-5 flex gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1 rounded-[13px]"
              onClick={onClose}
              disabled={loading}
            >
              {cancelLabel}
            </Button>
            <Button
              ref={confirmRef}
              type="button"
              className={cn(
                "h-11 flex-[1.4] rounded-[13px] font-semibold",
                buttonClass,
              )}
              onClick={onConfirm}
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : null}
              {loading ? "处理中…" : confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
