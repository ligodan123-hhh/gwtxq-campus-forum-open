"use client";

import { Check, Copy, KeyRound, LoaderCircle, ShieldCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, apiRequest } from "@/lib/api-client";

type SetupState = {
  enrolled: boolean;
  secret: string | null;
  otpauthUri: string | null;
  qrDataUrl: string | null;
  testCode?: string;
};

export function StaffMfaClient() {
  const searchParams = useSearchParams();
  const challengeId = searchParams.get("challenge") ?? "";
  const mode = searchParams.get("mode") === "setup" ? "setup" : "verify";
  const returnTo = searchParams.get("returnTo")?.startsWith("/admin")
    ? searchParams.get("returnTo")!
    : "/admin";
  const [setup, setSetup] = useState<SetupState | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!challengeId) {
      setError("MFA 验证链接无效，请返回后台登录页重试。");
      return;
    }
    void apiRequest<SetupState>(
      `/api/admin/auth/mfa?challenge=${encodeURIComponent(challengeId)}`,
    )
      .then(setSetup)
      .catch((caught) =>
        setError(
          caught instanceof ApiClientError
            ? caught.message
            : "MFA 验证已过期，请重新登录。",
        ),
      );
  }, [challengeId]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{
        recoveryCodes: string[] | null;
        redirectTo: string | null;
      }>("/api/admin/auth/mfa", {
        method: "POST",
        body: JSON.stringify({ challengeId, code, returnTo }),
      });
      if (result.recoveryCodes) {
        setRecoveryCodes(result.recoveryCodes);
        return;
      }
      window.location.replace(result.redirectTo ?? returnTo);
    } catch (caught) {
      setError(
        caught instanceof ApiClientError
          ? caught.message
          : "MFA 验证失败，请稍后重试。",
      );
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  async function copyRecoveryCodes() {
    if (!recoveryCodes) return;
    await navigator.clipboard.writeText(recoveryCodes.join("\n"));
    setCopied(true);
  }

  if (recoveryCodes) {
    return (
      <MfaSurface>
        <span className="grid size-12 place-items-center rounded-[14px] bg-emerald-100 text-emerald-700">
          <Check className="size-6" />
        </span>
        <h1 className="mt-5 text-2xl font-bold">MFA 已启用</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          这些恢复码只显示一次。请保存到密码管理器，不要截图上传或发送给他人。
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2 rounded-[14px] bg-slate-950 p-4 font-mono text-sm text-white">
          {recoveryCodes.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Button type="button" variant="outline" className="min-h-12" onClick={() => void copyRecoveryCodes()}>
            <Copy className="size-4" />{copied ? "已复制" : "复制恢复码"}
          </Button>
          <Button type="button" className="min-h-12" onClick={() => window.location.replace("/admin")}>
            我已安全保存
          </Button>
        </div>
      </MfaSurface>
    );
  }

  return (
    <MfaSurface>
      <span className="grid size-12 place-items-center rounded-[14px] bg-cyan-100 text-cyan-800">
        {mode === "setup" ? <KeyRound className="size-6" /> : <ShieldCheck className="size-6" />}
      </span>
      <h1 className="mt-5 text-2xl font-bold">
        {mode === "setup" ? "绑定后台动态验证码" : "完成后台双重验证"}
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-500">
        {mode === "setup"
          ? "使用任意兼容 TOTP 的身份验证器扫描二维码，再输入当前 6 位动态验证码。"
          : "输入身份验证器中的 6 位动态验证码；无法使用验证器时可输入一条未使用的恢复码。"}
      </p>

      {mode === "setup" && !setup ? (
        <LoaderCircle className="mx-auto my-10 size-6 animate-spin text-cyan-700" />
      ) : null}
      {mode === "setup" && setup?.qrDataUrl ? (
        <div className="mt-5 grid justify-items-center gap-3">
          <img
            src={setup.qrDataUrl}
            alt="后台 MFA 绑定二维码"
            className="size-64 rounded-[14px] border border-slate-200 bg-white p-2"
          />
          <details className="w-full rounded-[12px] border border-slate-200 p-3 text-xs">
            <summary className="cursor-pointer font-semibold">无法扫码？显示手动密钥</summary>
            <code className="mt-2 block break-all rounded-lg bg-slate-100 p-2 text-slate-700">
              {setup.secret}
            </code>
          </details>
        </div>
      ) : null}
      {setup?.testCode ? <p data-test-staff-mfa className="mt-3 text-xs text-slate-400">本地 QA 动态码：{setup.testCode}</p> : null}

      <form className="mt-6 grid gap-4" onSubmit={submit}>
        <label htmlFor="staff-mfa-code" className="grid gap-2 text-sm font-semibold">
          {mode === "setup" ? "6 位动态验证码" : "动态验证码或恢复码"}
          <Input
            id="staff-mfa-code"
            inputMode={mode === "setup" ? "numeric" : "text"}
            autoComplete="one-time-code"
            value={code}
            maxLength={32}
            className="min-h-12 rounded-[10px] font-mono tracking-widest"
            onChange={(event) => setCode(event.target.value.trim())}
          />
        </label>
        {error ? (
          <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <Button type="submit" className="min-h-12 rounded-[10px]" disabled={busy || code.length < 6 || (mode === "setup" && !setup)}>
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
          {busy ? "正在验证" : mode === "setup" ? "启用 MFA" : "验证并进入后台"}
        </Button>
      </form>
    </MfaSurface>
  );
}

function MfaSurface({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-100 px-4 py-8 text-slate-950 dark:bg-slate-950 dark:text-slate-50">
      <section className="w-full max-w-[480px] rounded-[20px] border border-slate-200 bg-white p-6 shadow-[0_18px_60px_rgba(15,23,42,.10)] dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        {children}
      </section>
    </main>
  );
}
