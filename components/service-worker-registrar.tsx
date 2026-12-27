"use client";

import { useEffect } from "react";

/**
 * 仅在生产环境注册 Service Worker（离线缓存）。
 * 开发环境不注册，避免干扰热更新与调试。
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // 注册失败不影响功能，静默处理
      });
    };
    window.addEventListener("load", onLoad);
    return () => window.removeEventListener("load", onLoad);
  }, []);

  return null;
}
