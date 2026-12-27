"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="zh-CN">
      <body style={{ margin: 0, background: "#f7f8fa", color: "#17202a", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
          <section style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", border: "1px solid #e5e7eb", borderRadius: 24, background: "white", padding: 28, textAlign: "center", boxShadow: "0 16px 45px rgba(15,23,42,.08)" }}>
            <img src="/brand/gwtxq-icon-128.png" alt="校园同学圈" width="52" height="52" style={{ display: "block", margin: "0 auto 16px" }} />
            <div style={{ margin: "0 auto", width: 52, height: 52, borderRadius: 17, display: "grid", placeItems: "center", background: "#fff7ed", color: "#b45309", fontSize: 24 }}>!</div>
            <h1 style={{ margin: "18px 0 0", fontSize: 20 }}>网站暂时无法显示</h1>
            <p style={{ margin: "10px 0 0", color: "#64748b", lineHeight: 1.7, fontSize: 14 }}>这通常是短暂故障。请重新加载；如果仍未恢复，稍后再试。</p>
            <button type="button" onClick={retry} style={{ width: "100%", minHeight: 46, marginTop: 22, border: 0, borderRadius: 14, background: "#0f766e", color: "white", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>重新加载</button>
          </section>
        </main>
      </body>
    </html>
  );
}
