"use client";

// W11 (polish): shared modern UI primitives for the /admin workbench.
// Built dependency-free on top of the existing teal/slate token system so the
// whole admin surface stays visually consistent:
//   - adminToast()/AdminToastHost : global lightweight operation feedback
//   - AdminPill                  : status pill (rounded-full, tone-coded)
//   - AdminDrawer                : right slide-in detail/edit panel
//   - AdminTableShell / AdminThSortable / AdminTableSkeleton /
//     AdminTableEmpty / AdminPagination : composable modern table pieces
// All primitives use semantic tokens (bg-card / text-foreground / border-border)
// so they follow the global light/dark theme automatically.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  X,
} from "lucide-react";

import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Toast                                                               */
/* ------------------------------------------------------------------ */

type AdminToastTone = "success" | "danger" | "neutral";
type AdminToastDetail = { message: string; tone: AdminToastTone };

const ADMIN_TOAST_EVENT = "gdufs:admin-toast";

/** Fire a lightweight operation toast anywhere in the admin tree. */
export function adminToast(message: string, tone: AdminToastTone = "success") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<AdminToastDetail>(ADMIN_TOAST_EVENT, {
      detail: { message, tone },
    }),
  );
}

/** Mount once in the admin shell; renders queued toasts. */
export function AdminToastHost() {
  const [toasts, setToasts] = useState<Array<AdminToastDetail & { id: number }>>(
    [],
  );
  const nextId = useRef(0);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<AdminToastDetail>).detail;
      if (!detail?.message) return;
      const id = ++nextId.current;
      setToasts((current) => [...current.slice(-2), { id, ...detail }]);
      window.setTimeout(() => {
        setToasts((current) => current.filter((item) => item.id !== id));
      }, 2500);
    };
    window.addEventListener(ADMIN_TOAST_EVENT, onToast);
    return () => window.removeEventListener(ADMIN_TOAST_EVENT, onToast);
  }, []);

  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-6 left-1/2 z-[120] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col items-center gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          data-testid="admin-toast"
          className={cn(
            "pointer-events-auto flex w-auto max-w-full items-center gap-2.5 rounded-[12px] px-4 py-2.5 text-sm font-medium shadow-xl backdrop-blur",
            "bg-[rgba(20,20,20,0.92)] text-white",
            toast.tone === "danger" && "bg-[rgba(120,30,38,0.94)]",
          )}
        >
          <span
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              toast.tone === "success" && "bg-emerald-400",
              toast.tone === "danger" && "bg-red-300",
              toast.tone === "neutral" && "bg-slate-300",
            )}
          />
          <span className="min-w-0 break-words">{toast.message}</span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status pill                                                        */
/* ------------------------------------------------------------------ */

export type AdminPillTone =
  | "success"
  | "warning"
  | "danger"
  | "neutral"
  | "info"
  | "brand";

const PILL_STYLES: Record<AdminPillTone, string> = {
  success: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  warning: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  danger: "bg-red-500/12 text-red-700 dark:text-red-300",
  neutral: "bg-secondary text-muted-foreground",
  info: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  brand: "bg-primary/12 text-primary",
};

export function AdminPill({
  tone = "neutral",
  children,
  className,
}: {
  tone?: AdminPillTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        PILL_STYLES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Right drawer                                                       */
/* ------------------------------------------------------------------ */

export function AdminDrawer({
  open,
  title,
  description,
  children,
  footer,
  onClose,
}: {
  open: boolean;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  usePageScrollLock(open && mounted);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[110]">
      <div
        className="absolute inset-0 bg-foreground/24 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        data-testid="admin-drawer"
        className="frosted-sheet absolute inset-y-0 right-0 flex w-full max-w-[480px] flex-col shadow-2xl [-webkit-overflow-scrolling:touch]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/60 px-5 py-4">
          <div className="min-w-0">
            <h2 className="break-words text-[16px] font-bold leading-6">
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="关闭面板"
            onClick={onClose}
            className="tap-feedback -mr-1 -mt-1 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-border/60 px-5 py-3">{footer}</div>
        ) : null}
      </aside>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Composable table pieces                                            */
/* ------------------------------------------------------------------ */

export function AdminTableShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[16px] border border-border/70 bg-card",
        className,
      )}
    >
      {children}
    </div>
  );
}

export type AdminSortDirection = "asc" | "desc";

export function AdminThSortable({
  label,
  active,
  direction,
  onClick,
  className,
}: {
  label: string;
  active: boolean;
  direction: AdminSortDirection | null;
  onClick: () => void;
  className?: string;
}) {
  return (
    <th className={cn("p-0 text-left", className)}>
      <button
        type="button"
        onClick={onClick}
        className="flex h-9 w-full items-center gap-1 rounded-[8px] px-3 text-[12px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      >
        <span className="truncate">{label}</span>
        {active && direction === "asc" ? (
          <ArrowUp className="size-3.5 shrink-0 text-primary" />
        ) : active && direction === "desc" ? (
          <ArrowDown className="size-3.5 shrink-0 text-primary" />
        ) : (
          <ArrowUpDown className="size-3.5 shrink-0 opacity-40" />
        )}
      </button>
    </th>
  );
}

export function AdminTableSkeleton({
  rows = 6,
  columns = 4,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="divide-y divide-border/50" aria-label="正在加载数据">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="flex items-center gap-4 px-4 py-4">
          {Array.from({ length: columns }).map((__, colIndex) => (
            <div
              key={colIndex}
              className={cn(
                "h-3 rounded-full bg-secondary/70",
                colIndex === 0 ? "w-1/4" : "flex-1",
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function AdminTableEmpty({
  title = "暂无数据",
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="grid size-14 place-items-center rounded-[16px] bg-secondary text-muted-foreground">
        <Inbox className="size-7" />
      </div>
      <p className="mt-4 text-[15px] font-semibold">{title}</p>
      {description ? (
        <p className="mt-1 max-w-sm text-[13px] leading-5 text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function AdminPagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const go = useCallback(
    (next: number) => {
      if (next < 1 || next > totalPages) return;
      onPageChange(next);
    },
    [onPageChange, totalPages],
  );
  if (total <= pageSize) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-4 py-3">
      <p className="text-[12px] text-muted-foreground">
        第 {from}–{to} 条 · 共 {total} 条
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="上一页"
          disabled={page <= 1}
          onClick={() => go(page - 1)}
          className="tap-feedback grid size-8 place-items-center rounded-[8px] border border-border/70 text-muted-foreground disabled:opacity-40 disabled:pointer-events-none hover:bg-secondary"
        >
          <ChevronLeft className="size-4" />
        </button>
        <span className="px-2 text-[12px] font-semibold tabular-nums">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          aria-label="下一页"
          disabled={page >= totalPages}
          onClick={() => go(page + 1)}
          className="tap-feedback grid size-8 place-items-center rounded-[8px] border border-border/70 text-muted-foreground disabled:opacity-40 disabled:pointer-events-none hover:bg-secondary"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Post-type emotion colors (content circles)                          */
/* ------------------------------------------------------------------ */

// 闲置琥珀 / 搭子青 / 互助红 / 技能蓝 / 失物绿 / 树洞靛
export const ADMIN_POST_TYPE_COLORS: Record<string, string> = {
  market: "#E8913A",
  buddy: "#0EA5A0",
  errand: "#E5585F",
  skills: "#3B82F6",
  lost: "#22C55E",
  treehole: "#6366F1",
  daily: "#0F7A66",
  circle: "#8B9DAF",
};

export function adminPostTypeColor(type: string) {
  return ADMIN_POST_TYPE_COLORS[type] ?? "#0F7A66";
}
