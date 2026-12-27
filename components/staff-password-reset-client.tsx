"use client";

import { useState } from "react";
import { KeyRound, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, apiRequest } from "@/lib/api-client";

export function StaffPasswordResetClient() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ redirectTo: string }>(
        "/api/admin/auth/password",
        {
          method: "POST",
          body: JSON.stringify({
            currentPassword,
            newPassword,
            confirmPassword,
          }),
        },
      );
      window.location.replace(result.redirectTo);
    } catch (caught) {
      setError(
        caught instanceof ApiClientError
          ? caught.message
          : "密码更新失败，请稍后重试。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-slate-100 px-4 py-8 text-slate-950 dark:bg-slate-950 dark:text-slate-50">
      <section className="w-full max-w-[440px] rounded-[18px] border border-slate-200 bg-white p-6 shadow-[0_18px_60px_rgba(15,23,42,.10)] dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <span className="grid size-11 place-items-center rounded-[12px] bg-cyan-100 text-cyan-800 dark:bg-cyan-300 dark:text-slate-950">
          <KeyRound className="size-5" />
        </span>
        <h1 className="mt-5 text-2xl font-bold">首次登录，请设置新密码</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
          新密码至少 12 位，并同时包含字母和数字。完成后才可进入治理后台。
        </p>
        <form className="mt-6 grid gap-4" onSubmit={submit}>
          <PasswordField
            id="current-password"
            label="当前临时密码"
            value={currentPassword}
            onChange={setCurrentPassword}
          />
          <PasswordField
            id="new-password"
            label="新密码"
            value={newPassword}
            onChange={setNewPassword}
          />
          <PasswordField
            id="confirm-password"
            label="再次输入新密码"
            value={confirmPassword}
            onChange={setConfirmPassword}
          />
          {error ? (
            <p role="alert" className="rounded-[10px] bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-200">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="min-h-12 rounded-[10px]" disabled={busy}>
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
            保存并进入后台
          </Button>
        </form>
      </section>
    </main>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className="grid gap-2 text-sm font-semibold">
      {label}
      <Input
        id={id}
        type="password"
        autoComplete={id === "current-password" ? "current-password" : "new-password"}
        value={value}
        className="min-h-12 rounded-[10px]"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
