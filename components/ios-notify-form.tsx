"use client";

import { useState, type FormEvent } from "react";
import { Bell, CircleCheck, Mail } from "lucide-react";

/**
 * iOS 上线通知登记（前端占位）：仅做表单 UI 与本地 Toast，
 * 不接真实后端。iOS 版正式开放时再替换为真实订阅接口。
 */
export function IosNotifyForm() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("请输入有效的邮箱地址");
      return;
    }
    setError("");
    setDone(true);
    setEmail("");
  };

  if (done) {
    return (
      <p className="flex items-center gap-2 rounded-[14px] border border-primary/25 bg-primary/8 px-3.5 py-3 text-sm text-primary">
        <CircleCheck className="size-4 shrink-0" />
        已登记，iOS 版上线后将第一时间通过邮件通知你。
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-2" noValidate>
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="h-11 w-full rounded-full border border-input bg-background pl-10 pr-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring/30"
          />
        </label>
        <button
          type="submit"
          className="tap-feedback inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-secondary px-4 text-sm font-medium text-secondary-foreground transition hover:bg-secondary/80 active:scale-[0.98]"
        >
          <Bell className="size-4" />
          通知我
        </button>
      </div>
      {error ? (
        <p className="pl-3 text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
