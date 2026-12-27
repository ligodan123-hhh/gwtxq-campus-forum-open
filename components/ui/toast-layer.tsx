"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

import {
  TOAST_EVENT,
  dismissToast,
  type ToastPayload,
} from "@/lib/toast";

/**
 * 通用 Toast 渲染层（对齐 APP22 基线第四节）。
 * 底部上方 80px 居中，深色半透明底 rgba(20,20,20,0.92)，圆角 12，白字 14。
 * 多条垂直排队，自动消失。
 */
export function ToastLayer() {
  const [toasts, setToasts] = useState<ToastPayload[]>([]);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastPayload>).detail;
      if (!detail?.message) return;
      setToasts((current) => [...current.slice(-2), detail]);
    };
    const onDismiss = (event: Event) => {
      const { id } = (event as CustomEvent<{ id: number }>).detail;
      setToasts((current) => current.filter((item) => item.id !== id));
    };
    window.addEventListener(TOAST_EVENT, onToast);
    window.addEventListener("gdufs:app-toast-dismiss", onDismiss);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      window.removeEventListener("gdufs:app-toast-dismiss", onDismiss);
    };
  }, []);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = window.setTimeout(() => {
      setToasts((current) => current.slice(1));
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[80] flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.variant === "success"
            ? CheckCircle2
            : toast.variant === "error"
              ? AlertCircle
              : Info;
        const iconColor =
          toast.variant === "success"
            ? "text-emerald-400"
            : toast.variant === "error"
              ? "text-red-400"
              : "text-white/70";
        return (
          <div
            key={toast.id}
            data-testid="app-toast"
            className="toast-toast pointer-events-auto flex max-w-[90%] items-center gap-2.5 rounded-[12px] bg-[rgba(20,20,20,0.92)] px-5 py-3 text-sm text-white shadow-[0_8px_30px_rgba(0,0,0,0.25)] backdrop-blur"
          >
            <Icon className={`size-4 shrink-0 ${iconColor}`} />
            <span className="min-w-0 flex-1 leading-5">{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                className="shrink-0 rounded-[8px] px-2 py-1 text-[13px] font-semibold text-primary transition hover:bg-white/10"
                onClick={() => {
                  toast.action?.onClick();
                  dismissToast(toast.id);
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
            <button
              type="button"
              aria-label="关闭提示"
              className="shrink-0 rounded-full p-0.5 text-white/60 transition hover:bg-white/10 hover:text-white"
              onClick={() => dismissToast(toast.id)}
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
