"use client";

import { ArrowLeft, ArrowRight, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiClientError, apiRequest } from "@/lib/api-client";

export default function AdminLoginPage() {
  const databaseBackend = useDatabaseBackend();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [challenge, setChallenge] = useState<{
    challengeId: string;
    image: string;
    testCode?: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  async function loadCaptcha() {
    try {
      const next = await apiRequest<{
        challengeId: string;
        image: string;
        testCode?: string;
      }>("/api/admin/auth/captcha?purpose=login");
      setChallenge(next);
      setCaptcha("");
    } catch {
      setChallenge(null);
      setError("验证码加载失败，请刷新页面重试。");
    }
  }

  useEffect(() => {
    setHydrated(true);
    if (databaseBackend) void loadCaptcha();
  }, [databaseBackend]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!identifier.trim() || !password || !challenge) {
      setError("请填写后台邮箱、密码和图形验证码。");
      return;
    }
    if (captcha.length !== 5) {
      setError("请输入图片中的 5 位字符，字母不区分大小写。");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ redirectTo: string }>(
        "/api/admin/auth/login",
        {
          method: "POST",
          body: JSON.stringify({
            identifier,
            password,
            captcha,
            challengeId: challenge.challengeId,
          }),
        },
      );
      window.location.replace(result.redirectTo || "/admin");
    } catch (caught) {
      setError(
        caught instanceof ApiClientError
          ? caught.message
          : "后台登录失败，请稍后再试。",
      );
      await loadCaptcha();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      className="min-h-dvh bg-slate-100 px-4 py-8 text-slate-950 dark:bg-slate-950 dark:text-slate-50 sm:grid sm:place-items-center sm:py-12"
      data-testid="admin-login"
    >
      <div className="mx-auto w-full max-w-[920px] overflow-hidden rounded-[18px] border border-slate-200 bg-white shadow-[0_18px_60px_rgba(15,23,42,.10)] dark:border-slate-800 dark:bg-slate-900 sm:grid sm:grid-cols-[minmax(0,.82fr)_minmax(360px,1fr)]">
        <section className="hidden border-r border-slate-200 bg-slate-950 p-9 text-slate-50 dark:border-slate-800 sm:flex sm:flex-col sm:justify-between">
          <div>
            <span className="grid size-12 place-items-center rounded-[12px] bg-cyan-300 text-slate-950">
              <ShieldCheck className="size-6" />
            </span>
            <p className="mt-8 text-xs font-semibold text-cyan-300">
              校园同学圈
            </p>
            <h1 className="mt-2 text-3xl font-bold leading-tight">
              平台治理后台
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-7 text-slate-300">
              举报、身份、用户状态与平台配置在独立工作区处理。工作人员权限来自服务端角色，不与用户徽章或圈子角色混用。
            </p>
          </div>
          <p className="text-xs leading-5 text-slate-400">
            所有高风险操作均记录原因、操作者和审计轨迹。
          </p>
        </section>

        <section className="p-5 sm:p-9">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="grid size-10 place-items-center rounded-[10px] bg-slate-900 text-white sm:hidden">
                <ShieldCheck className="size-5" />
              </span>
              <p className="mt-4 text-xs font-semibold text-cyan-700 dark:text-cyan-300 sm:mt-0">
                工作人员专用入口
              </p>
              <h2 className="mt-1 text-2xl font-bold">登录治理后台</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
                登录后直接进入与你职责相符的模块，不提供身份切换。
              </p>
            </div>
            <Link
              href="/login"
              prefetch={false}
              className="inline-flex min-h-10 shrink-0 items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="size-3.5" />
              社区登录
            </Link>
          </div>

          {!databaseBackend ? (
            <div className="mt-6 rounded-[12px] border border-amber-200 bg-amber-50 px-3 py-3 text-sm leading-6 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
              平台治理后台当前不可用，请联系系统负责人检查服务状态。
            </div>
          ) : null}

          <form className="mt-7 space-y-5" onSubmit={submit}>
            <div>
              <label htmlFor="staff-identifier" className="text-sm font-semibold">
                后台账号
              </label>
              <Input
                id="staff-identifier"
                type="email"
                autoComplete="username"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder="staff@example.com"
                className="mt-2 min-h-12 rounded-[10px]"
                disabled={!hydrated || !databaseBackend || busy}
              />
            </div>
            <div>
              <label htmlFor="staff-password" className="text-sm font-semibold">
                密码
              </label>
              <Input
                id="staff-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="输入后台账号密码"
                className="mt-2 min-h-12 rounded-[10px]"
                disabled={!hydrated || !databaseBackend || busy}
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="staff-captcha" className="text-sm font-semibold">
                  图形验证码
                </label>
                <button
                  type="button"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-[9px] px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800"
                  onClick={() => void loadCaptcha()}
                  disabled={!databaseBackend || busy}
                >
                  <RefreshCw className="size-3.5" />
                  换一张
                </button>
              </div>
              <div className="mt-2 grid grid-cols-[minmax(0,1fr)_144px] gap-2">
                <Input
                  id="staff-captcha"
                  aria-describedby="staff-captcha-hint"
                  autoComplete="off"
                  value={captcha}
                  maxLength={5}
                  className="min-h-12 rounded-[10px] uppercase"
                  placeholder="5 位字符"
                  disabled={!challenge || busy}
                  onChange={(event) =>
                    setCaptcha(
                      event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                    )
                  }
                />
                <div className="flex min-h-12 items-center justify-center overflow-hidden rounded-[10px] border border-slate-200 bg-slate-100 px-1 dark:border-slate-700 dark:bg-slate-800">
                  {challenge ? (
                    <img
                      src={challenge.image}
                      alt="后台登录图形验证码"
                      className="h-12 w-full object-contain"
                    />
                  ) : (
                    <RefreshCw className="size-4 animate-spin text-slate-400" />
                  )}
                </div>
              </div>
              <p
                id="staff-captcha-hint"
                className="mt-1.5 text-[11px] leading-5 text-slate-500 dark:text-slate-400"
              >
                共 5 位，不区分大小写。每次登录失败后验证码都会自动更换，请输入当前图片。
              </p>
              {challenge?.testCode ? (
                <p data-test-staff-captcha className="mt-1 text-[11px] text-slate-400">
                  本地 QA 验证码：{challenge.testCode}
                </p>
              ) : null}
            </div>
            {error ? (
              <p
                role="alert"
                className="rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/25 dark:text-red-200"
              >
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              className="min-h-12 w-full rounded-[10px] bg-slate-950 text-white hover:bg-slate-800 dark:bg-cyan-300 dark:text-slate-950 dark:hover:bg-cyan-200"
              disabled={!hydrated || !databaseBackend || !challenge || busy}
            >
              <LockKeyhole className="size-4" />
              {busy ? "正在验证权限" : "进入平台后台"}
              {!busy ? <ArrowRight className="size-4" /> : null}
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}
