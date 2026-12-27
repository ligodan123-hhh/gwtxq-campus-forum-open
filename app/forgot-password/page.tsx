"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import {
  AuthEmailGuidance,
  AuthFeedback,
  AuthShell,
} from "@/components/auth-shell";
import { useDatabaseBackend } from "@/components/public-runtime-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { AuthService } from "@/lib/auth-service";
import { maskEmailAddress } from "@/lib/email-display";
import { useRateLimitCountdown } from "@/hooks/use-rate-limit-countdown";

export default function ForgotPasswordPage() {
  const databaseBackend = useDatabaseBackend();
  const localQaVisible = process.env.NEXT_PUBLIC_ENABLE_LOCAL_QA === "true";
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [mockCode, setMockCode] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busyAction, setBusyAction] = useState<"request" | "reset" | null>(null);
  const [codeRequested, setCodeRequested] = useState(false);
  const [completed, setCompleted] = useState(false);
  const resendCooldown = useRateLimitCountdown("password-reset", email);
  const resendCountdown = resendCooldown.remainingSeconds;

  async function requestCode() {
    if (busyAction || resendCountdown > 0 || !email.trim()) return;
    setBusyAction("request");
    setError("");
    setNotice("");
    if (databaseBackend) {
      try {
        const result = await apiRequest<{ testCode?: string }>("/api/auth/reset", {
          method: "POST",
          body: JSON.stringify({ action: "request", email }),
        });
        setMockCode(result.testCode ?? "");
        setNotice(`如果该邮箱已注册，验证码已发送至 ${maskEmailAddress(email)}。`);
        setCodeRequested(true);
        resendCooldown.start(60);
      } catch (caught) {
        const requestError = caught as ApiClientError;
        resendCooldown.startFromError(requestError);
        const retryAfter = Number(requestError.details?.retryAfterSeconds ?? 0);
        setError(
          requestError.code === "rate_limited" || requestError.code === "code_cooldown"
            ? `请求过于频繁，请${retryAfter > 0 ? `在 ${Math.ceil(retryAfter)} 秒后` : "稍后"}再试。`
            : requestError.code === "email_delivery_failed"
              ? "验证码发送失败，请稍后重试。"
              : requestError.message,
        );
      } finally {
        setBusyAction(null);
      }
      return;
    }
    const nextCode = AuthService.requestPasswordReset(email);
    setMockCode(nextCode ?? "");
    setNotice(`如果该邮箱已注册，验证码已发送至 ${maskEmailAddress(email)}。`);
    setCodeRequested(true);
    resendCooldown.start(60);
    setBusyAction(null);
  }

  async function reset() {
    setError("");
    if (password.length < (databaseBackend ? 8 : 6)) {
      setError(databaseBackend ? "新密码至少需要 8 位。" : "新密码至少需要 6 位。");
      return;
    }
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致，请重新确认。");
      return;
    }
    setBusyAction("reset");
    if (databaseBackend) {
      try {
        await apiRequest("/api/auth/reset", {
          method: "POST",
          body: JSON.stringify({ action: "confirm", email, code, password }),
        });
        setCompleted(true);
      } catch (caught) {
        const requestError = caught as ApiClientError;
        resendCooldown.startFromError(requestError);
        const retryAfter = Number(requestError.details?.retryAfterSeconds ?? 0);
        setError(
          requestError.code === "rate_limited"
            ? `尝试次数过多，请${retryAfter > 0 ? `在 ${Math.ceil(retryAfter)} 秒后` : "稍后"}再试。`
            : requestError.message,
        );
      } finally {
        setBusyAction(null);
      }
      return;
    }
    const ok = await AuthService.resetPassword(email, code, password);
    if (ok) setCompleted(true);
    else setError("验证码不正确或已经过期。");
    setBusyAction(null);
  }

  function changeEmail() {
    setCodeRequested(false);
    setCode("");
    setPassword("");
    setConfirmPassword("");
    setPasswordVisible(false);
    setMockCode("");
    setNotice("");
    setError("");
    resendCooldown.clear();
  }

  if (completed) {
    return (
      <AuthShell title="密码已更新" description="现在可以使用新密码重新登录。">
        <AuthFeedback tone="success">密码修改成功，其他已登录会话将按账号安全策略处理。</AuthFeedback>
        <Button asChild className="mt-5 h-12 w-full rounded-[14px]">
          <Link href="/login" prefetch={false}>返回登录</Link>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="找回密码" description="两步完成：先验证注册邮箱，再设置一个新密码。">
      <div className="space-y-4">
        <ol className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <li className={`flex-1 rounded-full px-3 py-1.5 text-center ${codeRequested ? "" : "bg-primary/10 text-primary"}`}>
            1. 验证邮箱
          </li>
          <li className={`flex-1 rounded-full px-3 py-1.5 text-center ${codeRequested ? "bg-primary/10 text-primary" : ""}`}>
            2. 设置新密码
          </li>
        </ol>
        <div>
          <label className="text-sm font-medium" htmlFor="reset-email">邮箱</label>
          <Input
            id="reset-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            className="mt-1.5 h-12 rounded-[14px] px-3.5"
            disabled={codeRequested || Boolean(busyAction)}
          />
        </div>

        {!codeRequested ? (
          <Button
            type="button"
            className="h-12 w-full rounded-[14px]"
            disabled={Boolean(busyAction) || !email.trim()}
            onClick={() => void requestCode()}
          >
            {busyAction === "request" ? "正在发送…" : "获取验证码"}
          </Button>
        ) : (
          <>
            {notice ? <AuthFeedback tone="success">{notice}</AuthFeedback> : null}
            {localQaVisible && mockCode ? (
              <p data-mock-reset-code className="rounded-[14px] bg-primary/10 p-3 font-mono text-sm">
                QA 验证码：{mockCode}
              </p>
            ) : null}

            <div>
              <label className="text-sm font-medium" htmlFor="reset-code">验证码</label>
              <Input
                id="reset-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="mt-1.5 h-12 rounded-[14px] text-center font-mono text-lg tracking-[0.25em]"
              />
            </div>

            <div>
              <label className="text-sm font-medium" htmlFor="reset-password">新密码</label>
              <div className="relative">
                <Input
                  id="reset-password"
                  type={passwordVisible ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={databaseBackend ? "至少 8 位" : "至少 6 位"}
                  className="mt-1.5 h-12 rounded-[14px] px-3.5 pr-12"
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 mt-1.5 grid min-h-12 min-w-12 place-items-center rounded-r-[14px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  aria-label={passwordVisible ? "隐藏新密码" : "显示新密码"}
                  aria-pressed={passwordVisible}
                  onClick={() => setPasswordVisible((visible) => !visible)}
                >
                  {passwordVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div>
              <label className="text-sm font-medium" htmlFor="reset-password-confirm">再输一次新密码</label>
              <Input
                id="reset-password-confirm"
                type={passwordVisible ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="两次输入要一致"
                className="mt-1.5 h-12 rounded-[14px] px-3.5"
              />
              <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                两次输入必须一致；建议用英文和数字，避免中文输入法或浏览器「自动生成密码」导致记错。
              </p>
              {confirmPassword && password !== confirmPassword ? (
                <p className="mt-1 text-xs font-medium text-destructive">两次输入的密码不一致。</p>
              ) : null}
            </div>

            <Button
              type="button"
              className="h-12 w-full rounded-[14px]"
              disabled={Boolean(busyAction) || code.length !== 6 || !password || password !== confirmPassword}
              onClick={() => void reset()}
            >
              {busyAction === "reset" ? "正在更新…" : "更新密码"}
            </Button>

            <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
              <button
                type="button"
                className="inline-flex min-h-11 items-center font-medium text-primary enabled:hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground"
                disabled={Boolean(busyAction) || resendCountdown > 0}
                onClick={() => void requestCode()}
              >
                {busyAction === "request"
                  ? "正在发送…"
                  : resendCountdown > 0
                    ? `${resendCountdown} 秒后可重发`
                    : "重新发送"}
              </button>
              <button
                type="button"
                className="inline-flex min-h-11 items-center text-muted-foreground hover:text-foreground hover:underline"
                disabled={Boolean(busyAction)}
                onClick={changeEmail}
              >
                修改邮箱
              </button>
            </div>

            <AuthEmailGuidance email={email} />
          </>
        )}

        {error ? <AuthFeedback tone="error">{error}</AuthFeedback> : null}

        <Link href="/login" prefetch={false} className="inline-flex min-h-11 items-center text-sm text-primary hover:underline">
          返回登录
        </Link>
      </div>
    </AuthShell>
  );
}
