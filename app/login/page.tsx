"use client";

import { Eye, EyeOff } from "lucide-react";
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
import { safeCommunityReturnPath } from "@/lib/route-access";
import { useRateLimitCountdown } from "@/hooks/use-rate-limit-countdown";

type InlineSignup = { email: string; challengeId: string };

function looksLikeEmail(value: string) {
  return /^\S+@\S+\.\S+$/.test(value.trim());
}

/**
 * 一个入口同时完成「登录」和「第一次注册」。
 *
 * 学生第一次来时不需要先去 /register：在登录框里填邮箱和密码点登录，如果这个
 * 邮箱还没注册，页面原地发验证码、收验证码、设置昵称与密码，完成后直接进入。
 * 已有的旧注册页仍然可用，但不再是必经步骤。
 */
export default function LoginPage() {
  const databaseBackend = useDatabaseBackend();
  const registrationOpen = useRegistrationOpen();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const loginCooldown = useRateLimitCountdown("login", identifier);

  const [signup, setSignup] = useState<InlineSignup | null>(null);
  const [signupOffer, setSignupOffer] = useState("");
  const [signupCode, setSignupCode] = useState("");
  const [signupName, setSignupName] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupPasswordConfirm, setSignupPasswordConfirm] = useState("");
  const [signupNotice, setSignupNotice] = useState("");
  const [signupError, setSignupError] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const resendSecondsLeft = Math.max(0, 60 - Math.floor((now - resendAt) / 1000));

  const resendSignupCode = async () => {
    if (!signup || busy || resendSecondsLeft > 0) return;
    setBusy(true);
    setSignupError("");
    try {
      const result = await apiRequest<{ challengeId: string; email: string; testCode?: string }>(
        "/api/auth/register",
        { method: "POST", body: JSON.stringify({ email: signup.email }) },
      );
      if (result.testCode) {
        sessionStorage.setItem(`gdufs-server-email-code:${result.email}`, result.testCode);
      }
      setSignup({ email: result.email, challengeId: result.challengeId });
      setResendAt(Date.now());
      setSignupNotice(`新的验证码已发到 ${result.email}，也看一眼垃圾邮件文件夹。`);
    } catch (caught) {
      const requestError = caught as ApiClientError;
      const retryAfter = Number(requestError.details?.retryAfterSeconds ?? 0);
      setSignupError(
        requestError.code === "rate_limited" && retryAfter > 0
          ? `验证码发得太频繁了，请在 ${Math.ceil(retryAfter / 60)} 分钟后再试。`
          : requestError.message,
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setHydrated(true);
    if (databaseBackend) return;
    let cancelled = false;
    // Local demo accounts are not part of the database-backed login payload.
    void Promise.all([
      import("@/lib/auth-service"),
      import("@/lib/mock-data"),
    ]).then(([{ AuthService }, { isLoggedIn }]) => {
      if (cancelled) return;
      AuthService.initialize();
      if (isLoggedIn()) window.location.replace("/");
    }).catch(() => {
      if (!cancelled) setError("本地登录模块加载失败，请刷新后重试。");
    });
    return () => { cancelled = true; };
  }, [databaseBackend]);

  const returnHref = () =>
    safeCommunityReturnPath(
      typeof window === "undefined"
        ? null
        : new URLSearchParams(window.location.search).get("from"),
    );

  const continueVerification = (email: string) => {
    window.location.href = `/verify-email?email=${encodeURIComponent(email)}&from=login&returnTo=${encodeURIComponent(returnHref())}`;
  };

  const suggestedHandles = (email: string) => {
    const base =
      email
        .split("@")[0]
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "")
        .slice(0, 16) || "student";
    const suffix = () => Math.random().toString(36).slice(2, 6);
    return [`${base}_${suffix()}`, `${base}_${suffix()}${suffix()}`, `${base}${suffix()}`].filter(
      (value) => value.length >= 3 && value.length <= 24,
    );
  };

  async function beginInlineSignup(email: string) {
    setBusy(true);
    setError("");
    setErrorCode("");
    try {
      const result = await apiRequest<{ challengeId: string; email: string; testCode?: string }>(
        "/api/auth/register",
        { method: "POST", body: JSON.stringify({ email }) },
      );
      if (result.testCode) {
        sessionStorage.setItem(`gdufs-server-email-code:${result.email}`, result.testCode);
      }
      setSignup({ email: result.email, challengeId: result.challengeId });
      setSignupName(result.email.split("@")[0].slice(0, 20));
      setResendAt(Date.now());
      setSignupNotice(
        `验证码已发到 ${result.email}，填好验证码和密码就能创建账号。如果这个邮箱其实已有账号，下一步会提示你直接登录。`,
      );
    } catch (caught) {
      const requestError = caught as ApiClientError;
      setErrorCode(requestError.code);
      const retryAfter = Number(requestError.details?.retryAfterSeconds ?? 0);
      setError(
        requestError.code === "email_delivery_failed"
          ? "验证码暂时发送失败，请稍后再试，或换一个邮箱。"
          : requestError.code === "rate_limited" && retryAfter > 0
            ? `验证码发送太频繁了，请在 ${Math.ceil(retryAfter / 60)} 分钟后再试；如果只是登录已有账号，直接输密码即可。`
            : requestError.message,
      );
    } finally {
      setBusy(false);
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setErrorCode("");
    setSignupOffer("");

    if (!identifier.trim() || !password) {
      setError("请填写邮箱或用户名和密码。");
      return;
    }

    setBusy(true);
    if (databaseBackend) {
      try {
        await apiRequest("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ identifier, password }),
        });
        window.location.href = returnHref();
      } catch (caught) {
        const requestError = caught as ApiClientError;
        if (requestError.code === "email_unverified") {
          const email =
            typeof requestError.details?.email === "string"
              ? requestError.details.email
              : identifier.includes("@")
                ? identifier.trim()
                : "";
          if (email) {
            continueVerification(email);
            return;
          }
        }
        // 不再「猜测这个邮箱是不是新用户」：注册接口为避免账号枚举一律不再告知邮箱是否存在，
        // 自动跳注册会把「密码错了的老用户」也带进注册流程。改为给出显式入口由用户自己选。
        if (registrationOpen && requestError.code === "invalid_credentials" && looksLikeEmail(identifier)) {
          setSignupOffer(identifier.trim().toLowerCase());
        }
        setErrorCode(requestError.code);
        loginCooldown.startFromError(requestError);
        const retryAfter = Number(requestError.details?.retryAfterSeconds ?? 0);
        setError(
          requestError.code === "email_unverified"
            ? "这是一条旧版待验证账号，请使用注册邮箱继续完成验证。"
            : requestError.code === "rate_limited" && retryAfter > 0
              ? `登录尝试过于频繁，请在 ${Math.ceil(retryAfter)} 秒后重试。`
              : requestError.code === "invalid_credentials"
                ? "账号或密码不正确。忘记密码可以点上方「忘记密码？」重设；还没有账号可以创建。"
                : requestError.message,
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    try {
      const { AuthService } = await import("@/lib/auth-service");
      const result = await AuthService.login(identifier, password);
      if (result.ok) {
        window.location.href = returnHref();
        return;
      }
      if (result.reason === "unverified") {
        continueVerification(result.email);
        return;
      }
      setErrorCode("invalid_credentials");
      setError("邮箱、用户名或密码错误。");
    } catch {
      setError("本地登录模块加载失败，请刷新后重试。");
    }
    setBusy(false);
  };

  const completeInlineSignup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!signup) return;
    setSignupError("");
    if (signupCode.length !== 6) {
      setSignupError("请输入邮件里的六位验证码。");
      return;
    }
    if (signupPassword.length < 8) {
      setSignupError("密码至少需要 8 位。");
      return;
    }
    if (signupPassword !== signupPasswordConfirm) {
      setSignupError("两次输入的密码不一致，请重新确认。");
      return;
    }
    setBusy(true);
    try {
      const verified = await apiRequest<{ registrationReady?: boolean; proofToken?: string }>(
        "/api/auth/verify",
        {
          method: "POST",
          body: JSON.stringify({
            email: signup.email,
            code: signupCode,
            challengeId: signup.challengeId,
          }),
        },
      );
      if (!verified.registrationReady) {
        setSignupError("这次注册还差一步，请重新获取验证码后再试。");
        return;
      }
      const handles = suggestedHandles(signup.email);
      const nickname = signupName.trim() || signup.email.split("@")[0];
      let lastError: unknown = null;
      for (const handle of handles) {
        try {
          await apiRequest("/api/auth/register/complete", {
            method: "POST",
            body: JSON.stringify({
              challengeId: signup.challengeId,
              handle,
              nickname,
              password: signupPassword,
              proofToken: verified.proofToken,
            }),
          });
          sessionStorage.removeItem(`gdufs-server-email-code:${signup.email}`);
          window.location.href = returnHref();
          return;
        } catch (caught) {
          lastError = caught;
          const requestError = caught as ApiClientError;
          if (requestError.code !== "username_taken") break;
        }
      }
      throw lastError ?? new Error("创建账号失败，请稍后重试。");
    } catch (caught) {
      const requestError = caught as ApiClientError;
      setSignupError(
        requestError.code === "registration_proof_invalid"
          ? "验证码已失效，请返回登录重来一次。"
          : requestError.code === "account_exists"
            ? "这个邮箱已经有账号了：请点下方「我已经有账号，返回登录」，忘记密码可以用「忘记密码？」重置。"
            : requestError.message || "创建账号失败，请稍后重试。",
      );
    } finally {
      setBusy(false);
    }
  };

  if (signup) {
    return (
      <AuthShell
        title="第一次来？几步就能进"
        description={`验证 ${signup.email}，设置昵称和密码后直接进入同学圈。`}
        showStaffEntry
        footer={<AuthLegalText action="注册" />}
      >
        <form onSubmit={completeInlineSignup} className="space-y-4" noValidate>
          <ol className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground" aria-label="注册进度">
            <li className="flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-primary">
              <span className="grid size-4 place-items-center rounded-full bg-primary text-[10px] text-primary-foreground">1</span>
              验证邮箱
            </li>
            <li className="h-px w-4 bg-border" aria-hidden="true" />
            <li className="flex items-center gap-1.5 rounded-full bg-secondary/70 px-2.5 py-1">
              <span className="grid size-4 place-items-center rounded-full bg-muted text-[10px] text-muted-foreground">2</span>
              设置昵称与密码
            </li>
          </ol>

          {signupNotice ? <AuthFeedback tone="success">{signupNotice}</AuthFeedback> : null}

          <div>
            <label htmlFor="signup-code" className="text-sm font-medium">六位验证码</label>
            <Input
              id="signup-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={signupCode}
              onChange={(event) => setSignupCode(event.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              className="mt-1.5 h-13 rounded-[14px] text-center font-mono text-[22px] tracking-[0.42em]"
              disabled={busy}
              required
            />
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="text-[11.5px] leading-5 text-muted-foreground">没收到？看一下垃圾邮件。</p>
              <button
                type="button"
                onClick={() => void resendSignupCode()}
                disabled={busy || resendSecondsLeft > 0}
                className="inline-flex min-h-9 items-center text-[11.5px] font-medium text-primary transition-opacity hover:underline disabled:text-muted-foreground disabled:no-underline"
              >
                {resendSecondsLeft > 0 ? `${resendSecondsLeft} 秒后可重发` : "重新发送验证码"}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="signup-name" className="text-sm font-medium">昵称</label>
            <Input
              id="signup-name"
              value={signupName}
              onChange={(event) => setSignupName(event.target.value)}
              placeholder="同学怎么称呼你"
              className="mt-1.5 h-12 rounded-[14px] px-3.5"
              autoComplete="nickname"
              maxLength={30}
              disabled={busy}
            />
          </div>

          <div>
            <label htmlFor="signup-password" className="text-sm font-medium">设置密码</label>
            <Input
              id="signup-password"
              type={passwordVisible ? "text" : "password"}
              value={signupPassword}
              onChange={(event) => setSignupPassword(event.target.value)}
              placeholder="至少 8 位"
              className="mt-1.5 h-12 rounded-[14px] px-3.5"
              autoComplete="new-password"
              disabled={busy}
              required
            />
          </div>

          <div>
            <label htmlFor="signup-password-confirm" className="text-sm font-medium">再输一次密码</label>
            <Input
              id="signup-password-confirm"
              type={passwordVisible ? "text" : "password"}
              value={signupPasswordConfirm}
              onChange={(event) => setSignupPasswordConfirm(event.target.value)}
              placeholder="两次输入要一致"
              className="mt-1.5 h-12 rounded-[14px] px-3.5"
              autoComplete="new-password"
              disabled={busy}
              required
            />
            {signupPasswordConfirm && signupPassword !== signupPasswordConfirm ? (
              <p className="mt-1.5 text-[11.5px] font-medium text-destructive">两次输入的密码不一致。</p>
            ) : (
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted-foreground">
                建议用英文和数字，避免中文输入法或自动填充导致记错。
              </p>
            )}
          </div>

          {signupError ? <AuthFeedback tone="error">{signupError}</AuthFeedback> : null}

          <Button type="submit" disabled={busy} className="h-12 w-full rounded-[14px] text-[15px]">
            {busy ? "正在创建…" : "验证并进入同学圈"}
          </Button>

          <button
            type="button"
            className="inline-flex min-h-11 w-full items-center justify-center text-sm text-muted-foreground hover:text-foreground hover:underline"
            onClick={() => {
              setSignup(null);
              setSignupCode("");
              setSignupPassword("");
              setSignupError("");
            }}
            disabled={busy}
          >
            我已经有账号，返回登录
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="欢迎回来"
      description="登录后继续逛同学圈，看看校园里正在发生什么。"
      showStaffEntry
      footer={<AuthLegalText action="登录" />}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="rounded-[14px] border border-primary/15 bg-primary/[0.06] px-3.5 py-2.5 text-[12px] leading-5 text-foreground/80">
          <span className="font-semibold text-primary">已有账号直接登录</span>
          ：输入注册邮箱和密码即可。还没有账号的点下方「创建账号」，注册完成后再回来登录。
        </div>

        <div>
          <label htmlFor="login-handle" className="text-sm font-medium">邮箱或用户名</label>
          <Input
            id="login-handle"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="name@example.com"
            className="mt-1.5 h-12 rounded-[14px] px-3.5"
            disabled={!hydrated || busy}
            required
          />
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="login-password" className="text-sm font-medium">密码</label>
            <Link
              href="/forgot-password"
              prefetch={false}
              className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline focus-visible:rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              忘记密码？
            </Link>
          </div>
          <div className="relative">
            <Input
              id="login-password"
              type={passwordVisible ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="输入密码"
              className="h-12 rounded-[14px] px-3.5 pr-12"
              disabled={!hydrated || busy}
              required
            />
            <button
              type="button"
              className="absolute inset-y-0 right-0 grid min-h-12 min-w-12 place-items-center rounded-r-[14px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              aria-label={passwordVisible ? "隐藏输入内容" : "显示输入内容"}
              aria-pressed={passwordVisible}
              disabled={!hydrated || busy}
              onClick={() => setPasswordVisible((visible) => !visible)}
            >
              {passwordVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </div>
        </div>

        {error ? (
          <AuthFeedback tone="error">
            <p>{error}</p>
            {errorCode === "staff_account_separate" ? (
              <Link href="/admin/login" prefetch={false} className="mt-1.5 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                前往工作人员入口
              </Link>
            ) : errorCode === "password_reset_required" ? (
              <Link href="/forgot-password" prefetch={false} className="mt-1.5 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                现在重设密码
              </Link>
            ) : null}
            {signupOffer ? (
              <button
                type="button"
                onClick={() => void beginInlineSignup(signupOffer)}
                disabled={busy}
                className="mt-2 flex min-h-11 w-full items-center justify-center rounded-[12px] border border-border bg-background px-3 text-[12.5px] font-semibold text-foreground transition-colors hover:bg-secondary/60 disabled:opacity-60"
              >
                我是新同学，用 {signupOffer} 创建账号
              </button>
            ) : null}
          </AuthFeedback>
        ) : null}

        <Button type="submit" disabled={!hydrated || busy || loginCooldown.remainingSeconds > 0} className="h-12 w-full rounded-[14px] text-[15px] font-semibold shadow-sm">
          {busy ? "正在登录…" : loginCooldown.remainingSeconds > 0 ? `${loginCooldown.remainingSeconds} 秒后可重试` : "登录"}
        </Button>

        </form>

      <div className="mt-5 text-center text-sm">
        {registrationOpen ? (
          <>
            <span className="text-muted-foreground">还没有账号？</span>
            <Link href="/register" prefetch={false} className="ml-1 inline-flex min-h-11 items-center font-medium text-primary hover:underline">
              创建账号
            </Link>
          </>
        ) : (
          <span className="text-muted-foreground">新用户注册暂未开放</span>
        )}
      </div>
    </AuthShell>
  );
}