"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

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
import { safeCommunityReturnPath } from "@/lib/route-access";
import { useRateLimitCountdown } from "@/hooks/use-rate-limit-countdown";

type RegistrationPhase = "code" | "profile";

export function VerifyEmailClient() {
  const databaseBackend = useDatabaseBackend();
  const localQaVisible = process.env.NEXT_PUBLIC_ENABLE_LOCAL_QA === "true";
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "";
  const maskedEmail = email ? maskEmailAddress(email) : "你的邮箱";
  const fromLogin = searchParams.get("from") === "login";
  const returnTo = safeCommunityReturnPath(searchParams.get("returnTo"));
  const initialChallengeId = searchParams.get("challenge") ?? "";
  const [challengeId, setChallengeId] = useState(initialChallengeId);
  const newRegistration = Boolean(challengeId) && !fromLogin;
  const [phase, setPhase] = useState<RegistrationPhase>("code");
  const [code, setCode] = useState("");
  const [mockCode, setMockCode] = useState("");
  const [handle, setHandle] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    !email
      ? "没有找到待验证邮箱，请返回登录或注册。"
      : fromLogin
        ? `这是旧版待验证账号，请继续验证 ${maskedEmail}。`
        : `验证码请求已提交，邮件正发往 ${maskedEmail}（10 分钟内有效）；若稍后仍未收到，请查看垃圾邮件或订阅邮件文件夹。`,
  );
  const [noticeTone, setNoticeTone] = useState<"info" | "success">(
    email && !fromLogin ? "success" : "info",
  );
  const [sent, setSent] = useState(Boolean(email) && !fromLogin);
  const [busyAction, setBusyAction] = useState<
    "verify" | "resend" | "complete" | null
  >(null);
  const resendCooldown = useRateLimitCountdown("verification-resend", email);
  const resendCountdown = resendCooldown.remainingSeconds;

  useEffect(() => {
    setMockCode(
      localQaVisible
        ? sessionStorage.getItem(
            databaseBackend
              ? `gdufs-server-email-code:${email}`
              : `gdufs-mock-email-code:${email}`,
          ) ?? ""
        : "",
    );
  }, [databaseBackend, email, localQaVisible]);

  useEffect(() => {
    if (email && !fromLogin) resendCooldown.start(60);
  }, [email, fromLogin, resendCooldown.start]);

  async function verify() {
    setBusyAction("verify");
    setError("");
    if (databaseBackend) {
      try {
        const result = await apiRequest<{ registrationReady?: boolean }>(
          "/api/auth/verify",
          {
            method: "POST",
            body: JSON.stringify({
              email,
              code,
              ...(newRegistration ? { challengeId } : {}),
            }),
          },
        );
        sessionStorage.removeItem(`gdufs-server-email-code:${email}`);
        if (newRegistration && result.registrationReady) {
          setPhase("profile");
          setNotice("邮箱验证成功。现在设置账号资料，提交后才会创建正式账号。");
          setNoticeTone("success");
          setBusyAction(null);
          return;
        }
        window.location.href = returnTo;
      } catch (caught) {
        const requestError = caught as ApiClientError;
        resendCooldown.startFromError(requestError);
        const retryAfter = Number(
          requestError.details?.retryAfterSeconds ?? 0,
        );
        setError(
          requestError.code === "rate_limited"
            ? `尝试次数过多，请${retryAfter > 0 ? `在 ${Math.ceil(retryAfter)} 秒后` : "稍后"}再试。`
            : requestError.message,
        );
        setBusyAction(null);
      }
      return;
    }
    if (newRegistration) {
      if (AuthService.verifyRegistration(email, challengeId, code)) {
        sessionStorage.removeItem(`gdufs-mock-email-code:${email}`);
        setPhase("profile");
        setNotice("邮箱验证成功。现在设置账号资料，提交后才会创建正式账号。");
        setNoticeTone("success");
        setBusyAction(null);
        return;
      }
    } else if (AuthService.verifyEmail(email, code)) {
      sessionStorage.removeItem(`gdufs-mock-email-code:${email}`);
      window.location.href = returnTo;
      return;
    }
    setError("验证码不正确或已经过期，请重新获取。");
    setBusyAction(null);
  }

  async function completeRegistration(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const normalizedHandle = handle.trim().toLowerCase();
    if (!name.trim() || !normalizedHandle || !password) {
      setError("请填写完整信息。");
      return;
    }
    if (!/^[a-z0-9][a-z0-9_-]{2,23}$/.test(normalizedHandle)) {
      setError("用户名需为 3–24 位字母、数字、下划线或短横线。");
      return;
    }
    if (password.length < (databaseBackend ? 8 : 6)) {
      setError(databaseBackend ? "密码至少需要 8 位。" : "密码至少需要 6 位。");
      return;
    }
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致。");
      return;
    }
    setBusyAction("complete");
    if (databaseBackend) {
      try {
        await apiRequest("/api/auth/register/complete", {
          method: "POST",
          body: JSON.stringify({
            challengeId,
            handle: normalizedHandle,
            nickname: name.trim(),
            password,
          }),
        });
        window.location.href = returnTo;
      } catch (caught) {
        const requestError = caught as ApiClientError;
        setError(requestError.message);
        setBusyAction(null);
      }
      return;
    }
    const result = await AuthService.completeRegistration(challengeId, {
      handle: normalizedHandle,
      name: name.trim(),
      password,
    });
    if (result.ok) {
      window.location.href = returnTo;
      return;
    }
    setError(
      result.reason === "handle"
        ? "该用户名刚刚已被使用，请重新选择。"
        : result.reason === "email"
          ? "这个邮箱已经有账号了。请回登录页用密码登录；忘记密码可以点「忘记密码」重置。"
          : "邮箱验证已失效，请重新获取验证码。",
    );
    setBusyAction(null);
  }

  async function resend() {
    if (resendCountdown > 0 || busyAction || !email) return;
    setBusyAction("resend");
    setError("");
    setNotice("");
    if (databaseBackend) {
      try {
        const result = await apiRequest<{
          challengeId?: string;
          testCode?: string;
        }>("/api/auth/resend", {
          method: "POST",
          body: JSON.stringify({
            email,
            ...(newRegistration ? { challengeId } : {}),
          }),
        });
        if (newRegistration && result.challengeId) {
          setChallengeId(result.challengeId);
          const url = new URL(window.location.href);
          url.searchParams.set("challenge", result.challengeId);
          window.history.replaceState(null, "", url);
        }
        if (localQaVisible && result.testCode) {
          sessionStorage.setItem(
            `gdufs-server-email-code:${email}`,
            result.testCode,
          );
          setMockCode(result.testCode);
        }
        setNotice(`验证码请求已提交，邮件正发往 ${maskedEmail}（10 分钟内有效）；若稍后仍未收到，请查看垃圾邮件或订阅邮件文件夹。`);
        setNoticeTone("success");
        setSent(true);
        resendCooldown.start(Number((result as { retryAfterSeconds?: number })?.retryAfterSeconds) || 60);
      } catch (caught) {
        const requestError = caught as ApiClientError;
        resendCooldown.startFromError(requestError);
        const retryAfter = Number(
          requestError.details?.retryAfterSeconds ?? 0,
        );
        setError(
          requestError.code === "rate_limited" ||
            requestError.code === "code_cooldown"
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
    const result = newRegistration
      ? AuthService.resendRegistration(email, challengeId)
      : null;
    const nextCode = newRegistration
      ? result?.ok
        ? result.mockCode
        : null
      : AuthService.resendVerification(email);
    if (!nextCode) {
      setError("无法发送验证码，请返回登录或重新注册。");
      setBusyAction(null);
      return;
    }
    if (newRegistration && result?.ok) {
      setChallengeId(result.challengeId);
      const url = new URL(window.location.href);
      url.searchParams.set("challenge", result.challengeId);
      window.history.replaceState(null, "", url);
    }
    if (localQaVisible) {
      sessionStorage.setItem(`gdufs-mock-email-code:${email}`, nextCode);
      setMockCode(nextCode);
    }
    setNotice(`验证码请求已提交，邮件正发往 ${maskedEmail}（10 分钟内有效）；若稍后仍未收到，请查看垃圾邮件或订阅邮件文件夹。`);
    setNoticeTone("success");
    setSent(true);
    resendCooldown.start(60);
    setBusyAction(null);
  }

  return (
    <AuthShell
      title={
        phase === "profile"
          ? "设置账号资料"
          : fromLogin
            ? "继续完成邮箱验证"
            : "验证你的邮箱"
      }
      description={
        phase === "profile"
          ? "昵称和用户名会展示给其他同学；密码不会被保存在页面或浏览器中。"
          : "输入邮件中的六位验证码。验证成功前不会创建正式账号。"
      }
    >
      {phase === "profile" ? (
        <form onSubmit={completeRegistration} className="space-y-4" noValidate>
          {notice ? <AuthFeedback tone={noticeTone}>{notice}</AuthFeedback> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-name" className="text-sm font-medium">昵称</label>
              <Input
                id="reg-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如 林同学"
                className="mt-1.5 h-12 rounded-[14px] px-3.5"
                autoComplete="nickname"
                maxLength={30}
                required
              />
            </div>
            <div>
              <label htmlFor="reg-handle" className="text-sm font-medium">用户名</label>
              <Input
                id="reg-handle"
                value={handle}
                onChange={(event) => setHandle(event.target.value)}
                placeholder="morning-lin"
                className="mt-1.5 h-12 rounded-[14px] px-3.5"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={24}
                required
              />
            </div>
          </div>
          <p className="-mt-2 text-xs leading-5 text-muted-foreground">
            用户名是唯一标识，可使用字母、数字、下划线和短横线。
          </p>
          <div>
            <label htmlFor="reg-password" className="text-sm font-medium">密码</label>
            <Input
              id="reg-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={databaseBackend ? "至少 8 位" : "至少 6 位"}
              className="mt-1.5 h-12 rounded-[14px] px-3.5"
              autoComplete="new-password"
              required
            />
          </div>
          <div>
            <label htmlFor="reg-confirm" className="text-sm font-medium">确认密码</label>
            <Input
              id="reg-confirm"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="再次输入密码"
              className="mt-1.5 h-12 rounded-[14px] px-3.5"
              autoComplete="new-password"
              required
            />
          </div>
          {error ? <AuthFeedback tone="error">{error}</AuthFeedback> : null}
          <Button
            type="submit"
            disabled={Boolean(busyAction)}
            className="h-12 w-full rounded-[14px] text-[15px]"
          >
            {busyAction === "complete" ? "正在创建账号…" : "创建账号并进入同学圈"}
          </Button>
        </form>
      ) : (
        <div className="space-y-4">
          {localQaVisible && mockCode ? (
            <div
              data-mock-email-code
              className="rounded-[14px] border border-dashed border-primary/35 bg-primary/[0.07] p-3 text-sm"
            >
              <p className="font-semibold text-primary">本地 QA 验证码</p>
              <p className="mt-1 font-mono text-xl tracking-[0.28em]">{mockCode}</p>
            </div>
          ) : null}

          {notice ? <AuthFeedback tone={noticeTone}>{notice}</AuthFeedback> : null}

          <div>
            <label className="text-sm font-medium" htmlFor="verify-code">六位验证码</label>
            <Input
              id="verify-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              className="mt-1.5 h-12 rounded-[14px] text-center font-mono text-lg tracking-[0.25em]"
              placeholder="000000"
              disabled={!email || Boolean(busyAction)}
            />
          </div>

          {error ? <AuthFeedback tone="error">{error}</AuthFeedback> : null}

          <Button
            type="button"
            className="h-12 w-full rounded-[14px] text-[15px]"
            disabled={Boolean(busyAction) || code.length !== 6 || !email}
            onClick={() => void verify()}
          >
            {busyAction === "verify" ? "正在验证…" : "验证邮箱"}
          </Button>

          <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
            <button
              type="button"
              className="inline-flex min-h-11 items-center font-medium text-primary enabled:hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground"
              disabled={Boolean(busyAction) || resendCountdown > 0 || !email}
              onClick={() => void resend()}
            >
              {busyAction === "resend"
                ? "正在发送…"
                : resendCountdown > 0
                  ? `${resendCountdown} 秒后可重发`
                  : sent
                    ? "重新发送"
                    : "发送验证码"}
            </button>
            <Link
              href={fromLogin ? "/login" : "/register"}
              prefetch={false}
              className="inline-flex min-h-11 items-center text-muted-foreground hover:text-foreground hover:underline"
            >
              {fromLogin ? "返回登录" : "邮箱填错了？重新注册"}
            </Link>
          </div>

          {sent ? <AuthEmailGuidance email={email} /> : null}
        </div>
      )}
    </AuthShell>
  );
}
