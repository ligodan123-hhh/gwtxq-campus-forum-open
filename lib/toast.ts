"use client";

/**
 * 通用轻提示 Toast（对齐 APP22 基线第四节）。
 * 用法：showToast("已收藏") / showToast("已复制链接", { action: { label: "撤销", onClick } })
 * 自动消失 2500ms，带操作时延长到 4000ms；多条排队不重叠。
 */

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastOptions = {
  /** 可选操作按钮（如「撤销」），出现时延长到 4000ms */
  action?: ToastAction;
  /** 成功 / 错误 / 中性，决定左侧图标与色调 */
  variant?: "default" | "success" | "error";
  /** 自定义自动消失时长（ms），不传按基线规则 */
  duration?: number;
};

export type ToastPayload = {
  id: number;
  message: string;
  variant: "default" | "success" | "error";
  action?: ToastAction;
};

const TOAST_EVENT = "gdufs:app-toast";

let nextId = 1;

export function showToast(message: string, options: ToastOptions = {}) {
  if (typeof window === "undefined") return;
  const payload: ToastPayload = {
    id: nextId++,
    message,
    variant: options.variant ?? "default",
    action: options.action,
  };
  window.dispatchEvent(
    new CustomEvent<ToastPayload>(TOAST_EVENT, { detail: payload }),
  );
}

export function dismissToast(id: number) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ id: number }>("gdufs:app-toast-dismiss", {
      detail: { id },
    }),
  );
}

export { TOAST_EVENT };
