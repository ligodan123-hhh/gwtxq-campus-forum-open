"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { AuthFeedback, AuthLegalText, AuthShell } from "@/components/auth-shell";
import {
  useDatabaseBackend,
  useRegistrationOpen,
} from "@/components/public-runtime-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { AuthService } from "@/lib/auth-service";
import { useRateLimitCountdown } from "@/hooks/use-rate-limit-countdown";

export default function RegisterPage() {
  const databaseBackend = useDatabaseBackend();
  const registrationOpen = useRegistrationOpen();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const registerCooldown = useRateLimitCountdown("register", email);

  useEffect(() => {
    AuthService.initialize();
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setError("请输入有效的邮箱地址。");
      return;
    }

    setBusy(true);
    if (databaseBackend) {
      try {
        const result = await apiRequest<{
          challengeId: string;
          email: string;
          testCode?: string;
        }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ email: normalizedEmail }),
        });
        if (result.testCode) {
          sessionStorage.setItem(
            `gdufs-server-email-code:${result.email}`,
            result.testCode,
          );
        }
        window.location.href = `/verify-email?email=${encodeURIComponent(result.email)}&challenge=${encodeURIComponent(result.challengeId)}`;
      } catch (caught) {
        const requestError = caught as ApiClientError;
        registerCooldown.startFromError(requestError);
        const retryAfter = Number(
          requestError.details?.retryAfterSeconds ?? 0,
        );
        setError(
          requestError.code === "email_delivery_failed"
            ? "验证码暂时发送失败，账号尚未创建，请稍后重试。"
            : requestError.code === "legacy_verification_required"
              ? "这个邮箱有一条旧版待验证账号，请从登录页继续验证。"
              : requestError.code === "rate_limited"
                ? `请求过于频繁，请${retryAfter > 0 ? `在 ${Math.ceil(retryAfter)} 秒后` : "稍后"}再试。`
                : requestError.message,
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    const result = AuthService.startRegistration(normalizedEmail);
    setBusy(false);
    if (result.ok) {
      sessionStorage.setItem(
        `gdufs-mock-email-code:${result.email}`,
        result.mockCode,
      );
      window.location.href = `/verify-email?email=${encodeURIComponent(result.email)}&challenge=${encodeURIComponent(result.challengeId)}`;
      return;
    }
    setError("这个邮箱已经有账号了。请回登录页用密码登录；忘记密码可以点「忘记密码」重置。");
  };

  if (!registrationOpen) {
    return (
      <AuthShell title="注册暂未开放" description="已有账号仍可正常登录。">
        <AuthFeedback tone="info">
          邮件验证服务开放后即可使用普通邮箱注册，不需要邀请码。
        </AuthFeedback>
        <Button asChild className="mt-5 h-12 w-full rounded-[14px]">
          <Link href="/login" prefetch={false}>返回登录</Link>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="创建你的同学圈账号"
      description="先验证常用邮箱，验证成功后再设置昵称、用户名和密码。"
      footer={<AuthLegalText action="注册" />}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="reg-email" className="text-sm font-medium">邮箱</label>
          <Input
            id="reg-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            className="mt-1.5 h-12 rounded-[14px] px-3.5"
            autoComplete="email"
            disabled={busy}
            required
          />
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
            邮箱只用于登录、验证码和账号安全；没有验证成功前不会创建正式账号。
          </p>
        </div>

        {error ? (
          <AuthFeedback tone="error">
            <p>{error}</p>
            {error.includes("旧版待验证") ? (
              <Link
                href="/login"
                prefetch={false}
                className="mt-1.5 inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
              >
                前往登录并继续验证
              </Link>
            ) : null}
          </AuthFeedback>
        ) : null}

        <Button
          type="submit"
          disabled={busy || registerCooldown.remainingSeconds > 0}
          className="h-12 w-full rounded-[14px] text-[15px]"
        >
          {busy
            ? "正在发送验证码…"
            : registerCooldown.remainingSeconds > 0
              ? `${registerCooldown.remainingSeconds} 秒后可重试`
              : "发送验证码"}
        </Button>
      </form>

      <div className="mt-5 text-center text-sm">
        <span className="text-muted-foreground">已有账号？</span>
        <Link
          href="/login"
          prefetch={false}
          className="ml-1 inline-flex min-h-11 items-center font-medium text-primary hover:underline"
        >
          直接登录
        </Link>
      </div>
    </AuthShell>
  );
}
