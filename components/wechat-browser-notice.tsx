"use client";

import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import {
  WECHAT_BROWSER_HINT,
  WECHAT_COPY_FALLBACK_HINT,
  copyCurrentUrl,
  isWeChatBrowser,
} from "@/lib/wechat-client";

const DISMISS_KEY = "gwtxq.wechat.notice.dismissed";

/**
 * 微信内置浏览器提示条：只在微信里渲染，可关闭。
 * 作用是把「在浏览器打开」这条唯一可行的自救路径说清楚，不改动正常浏览器。
 */
export function WeChatBrowserNotice() {
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");

  useEffect(() => {
    if (!isWeChatBrowser()) return;
    document.documentElement.dataset.wechat = "true";
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      // 隐私模式可能禁止 storage，此时直接展示
    }
    setVisible(true);
    return () => {
      delete document.documentElement.dataset.wechat;
    };
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  const copy = async () => {
    const ok = await copyCurrentUrl();
    setCopied(ok ? "ok" : "fail");
  };

  return (
    <div
      data-wechat-notice="true"
      role="status"
      className="sticky top-0 z-[60] flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-[13px] leading-5 text-amber-900"
    >
      <p className="min-w-0 flex-1">
        {WECHAT_BROWSER_HINT}
        {copied === "ok" ? <span className="ml-1 font-medium">链接已复制。</span> : null}
        {copied === "fail" ? <span className="ml-1 font-medium">{WECHAT_COPY_FALLBACK_HINT}</span> : null}
      </p>
      <button
        type="button"
        onClick={copy}
        className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 text-[12px] font-medium text-amber-900"
      >
        {copied === "ok" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        复制网址
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="关闭提示"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-amber-900/70"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}