"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  Clock3,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  LoaderCircle,
  Lock,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";

import { IdentityStatusCard } from "@/components/identity-verification-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  CHSI_CODE_LENGTH,
  isSupportedChsiInput,
  isValidChsiCode,
  normalizeChsiCode,
} from "@/lib/chsi-code";
import type {
  CampusAccessStatus,
  VerificationMethod,
} from "@/lib/campus-capabilities";
import { cn } from "@/lib/utils";

type Session = {
  authenticated: boolean;
  user?: {
    email: string;
    emailVerified: boolean;
    campusAccessStatus: CampusAccessStatus;
  };
};

type Verification = {
  id: string;
  type: "student" | "alumni" | "staff" | "organization" | "institution" | "campus_service";
  method: VerificationMethod;
  status: "draft" | "pending" | "needs_changes" | "approved" | "rejected" | "revoked";
  submittedAt: string | null;
  verifiedAt: string | null;
  expiresAt: string | null;
  reviewNote: string;
};

/** 认证的四层：总览 → 选择方式 → 填写提交 → 审核结果 */
type Step = "overview" | "method" | "submit" | "result";
const STEP_TITLES: Record<Step, string> = {
  overview: "广外在校生认证",
  method: "选择认证方式",
  submit: "提交学信网验证码",
  result: "审核进度",
};

function friendlyError(error: unknown) {
  return error instanceof ApiClientError ? error.message : "操作失败，请稍后再试。";
}

function methodLabel(method: VerificationMethod) {
  if (method === "chsi_manual") return "学信网人工核验";
  if (method === "campus_email") return "校园邮箱辅助核验";
  if (method === "school_sso") return "学校统一身份";
  return "历史人工资料审核";
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString("zh-CN") : "";
}

/**
 * 每一层都写进浏览器历史：手机上按返回键回到上一层，而不是直接离开认证页。
 * 不用 useSearchParams，避免整页变成必须包 Suspense 的动态渲染。
 */
function useStepHistory() {
  const [step, setStep] = useState<Step>("overview");
  useEffect(() => {
    const read = () => {
      const value = new URLSearchParams(window.location.search).get("step");
      setStep(value === "method" || value === "submit" || value === "result" ? value : "overview");
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const go = useCallback((next: Step, replace = false) => {
    const url = new URL(window.location.href);
    if (next === "overview") url.searchParams.delete("step");
    else url.searchParams.set("step", next);
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    setStep(next);
    window.scrollTo({ top: 0 });
  }, []);
  const back = useCallback(() => {
    if (window.history.length > 1 && step !== "overview") window.history.back();
    else go("overview", true);
  }, [go, step]);
  return { step, go, back };
}

function StepDots({ step }: { step: Step }) {
  const order: Step[] = ["overview", "method", "submit", "result"];
  const index = order.indexOf(step);
  return (
    <ol className="mt-1 flex items-center gap-1.5" aria-label={`第 ${index + 1} 步，共 4 步`}>
      {order.map((item, position) => (
        <li
          key={item}
          className={cn(
            "h-1.5 rounded-full transition-all duration-200 ease-standard",
            position === index ? "w-5 bg-primary" : position < index ? "w-1.5 bg-primary/55" : "w-1.5 bg-border",
          )}
        />
      ))}
    </ol>
  );
}

function RowLink({
  icon,
  title,
  description,
  trailing,
  onClick,
  href,
  disabled,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  trailing?: ReactNode;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
}) {
  const className =
    "press flex min-h-[68px] w-full items-center gap-3 rounded-[16px] border border-border/60 bg-card px-4 py-3 text-left disabled:opacity-60";
  const content = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold">{title}</span>
        <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{description}</span>
      </span>
      {trailing ?? <ChevronRight className="size-5 shrink-0 text-muted-foreground" />}
    </>
  );
  if (href) {
    return (
      <Link href={href} className={className}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={className}>
      {content}
    </button>
  );
}

export function VerificationClient() {
  const queryClient = useQueryClient();
  const { step, go, back } = useStepHistory();
  const [chsiCode, setChsiCode] = useState("");
  const [notice, setNotice] = useState("");
  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => apiRequest<Session>("/api/auth/session"),
  });
  const requests = useQuery({
    queryKey: ["me", "verifications"],
    queryFn: () => apiRequest<Verification[]>("/api/me/verifications"),
  });
  const studentRecords =
    requests.data?.filter((item) => item.type === "student") ?? [];
  const latest = studentRecords[0];
  const legacyStatus = session.data?.user?.campusAccessStatus;
  const rawStatus = studentRecords.some((item) => item.status === "approved")
    ? "approved"
    : latest?.status ??
      (legacyStatus === "approved" ? "unverified" : legacyStatus) ??
      "unverified";
  const status: CampusAccessStatus = rawStatus === "draft" ? "unverified" : rawStatus;
  const approvedRecords = studentRecords.filter((item) => item.status === "approved");
  const pending = latest?.status === "pending";
  const needsChanges = latest?.status === "needs_changes";
  const normalizedChsiCode = normalizeChsiCode(chsiCode);
  const chsiInputError = chsiCode && !isSupportedChsiInput(chsiCode)
    ? "只支持英文字母、数字、空格和连字符，请检查输入。"
    : chsiCode && normalizedChsiCode.length !== CHSI_CODE_LENGTH
      ? `去除空格和连字符后应为 ${CHSI_CODE_LENGTH} 位，现在是 ${normalizedChsiCode.length} 位。`
      : "";

  async function refreshIdentity() {
    await Promise.all([
      session.refetch(),
      requests.refetch(),
      queryClient.invalidateQueries({ queryKey: ["me", "badges"] }),
      queryClient.invalidateQueries({ queryKey: ["feed"] }),
    ]);
  }

  const submitChsi = useMutation({
    mutationFn: () =>
      apiRequest<{ duplicateReview: boolean; idempotent: boolean; resubmitted?: boolean }>(
        "/api/verifications/chsi",
        {
          method: "POST",
          body: JSON.stringify({ code: normalizedChsiCode }),
        },
      ),
    onSuccess: async (result) => {
      setChsiCode("");
      setNotice(
        result.duplicateReview
          ? "申请已进入重复凭证人工复核，不会自动拒绝或封禁账号。"
          : result.resubmitted
            ? "新的在线验证码已重新提交，申请已回到审核队列。"
          : result.idempotent
            ? "该申请已在审核队列中，无需重复提交。"
            : "申请已提交。审核人员会在学信网官方页面人工核验。",
      );
      await refreshIdentity();
      go("result", true);
    },
    onError: (error) => setNotice(friendlyError(error)),
  });

  async function pasteCode() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setChsiCode(text.trim());
    } catch {
      setNotice("浏览器没有允许读取剪贴板，请长按输入框粘贴。");
    }
  }

  const loading = session.isLoading || requests.isLoading;
  const emailVerified = Boolean(session.data?.user?.emailVerified);

  const primaryEntry = status === "approved"
    ? null
    : pending
      ? { label: "查看审核进度", onClick: () => go("result") }
      : needsChanges
        ? { label: "按说明重新提交", onClick: () => go("submit") }
        : { label: "开始认证", onClick: () => go("method") };

  return (
    <main className="mx-auto min-h-dvh w-full max-w-[560px] px-4 pb-28 pt-3">
      <header className="sticky top-0 z-20 -mx-4 flex min-h-14 items-center gap-2 border-b border-border/50 bg-background/[.97] px-4">
        {step === "overview" ? (
          <Button asChild variant="ghost" size="icon" className="rounded-[12px]">
            <Link href="/me/badges" aria-label="返回身份与成就">
              <ArrowLeft className="size-5" />
            </Link>
          </Button>
        ) : (
          <Button type="button" variant="ghost" size="icon" className="rounded-[12px]" aria-label="返回上一步" onClick={back}>
            <ArrowLeft className="size-5" />
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold">{STEP_TITLES[step]}</h1>
          <StepDots step={step} />
        </div>
      </header>

      {loading ? (
        <LoaderCircle className="mx-auto mt-16 size-6 animate-spin text-primary" />
      ) : !emailVerified ? (
        <section className="mt-6 rounded-[18px] bg-card p-5 text-center">
          <h2 className="font-semibold">请先完成账号邮箱验证</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            账号邮箱只用于登录安全，不等于校园身份认证。
          </p>
          <Button asChild className="mt-4">
            <Link href="/settings/security">前往账号安全</Link>
          </Button>
        </section>
      ) : step === "overview" ? (
        <div key="overview" className="step-enter">
          <IdentityStatusCard
            status={status}
            detail={
              status === "approved"
                ? "认证默认有效 12 个月；到期前会提醒重新认证。"
                : needsChanges
                  ? latest?.reviewNote || "请按审核说明重新提交新的在线验证码。"
                  : pending
                    ? "申请正在人工审核，你仍可继续使用普通社区功能。"
                    : undefined
            }
          />

          <section className="mt-4 rounded-[18px] border border-border/60 bg-card p-4">
            <h2 className="text-sm font-bold">认证后会有什么变化</h2>
            <ul className="mt-3 grid gap-3">
              <li className="flex gap-3">
                <BadgeCheck className="mt-0.5 size-5 shrink-0 text-primary" />
                <p className="text-sm leading-6">昵称旁显示在校生花章，同学更放心和你搭子、交易</p>
              </li>
              <li className="flex gap-3">
                <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" />
                <p className="text-sm leading-6">一次性获得 <b className="num">+20</b> 成长值</p>
              </li>
              <li className="flex gap-3">
                <UsersRound className="mt-0.5 size-5 shrink-0 text-primary" />
                <p className="text-sm leading-6">满足创建圈子的身份条件（另需初次发声、友善互动两枚徽章）</p>
              </li>
            </ul>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              不认证也能正常发帖、回复、私信和加入圈子。认证由校园同学圈提供，不代表学校官方认证。
            </p>
          </section>

          {status === "approved" ? (
            <section className="mt-5">
              <h2 className="text-sm font-bold">认证记录</h2>
              <div className="mt-3 grid gap-2">
                {approvedRecords.map((record) => (
                  <div key={record.id} className="flex items-center justify-between gap-3 rounded-[16px] bg-card px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold">{methodLabel(record.method)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        广外在校生 · 已核验
                        {record.expiresAt ? ` · 有效至 ${formatDate(record.expiresAt)}` : ""}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-primary">已通过</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div className="mt-5 grid gap-2">
            <RowLink
              icon={<HelpCircle className="size-5" />}
              title="怎么拿到学信网验证码"
              description="图文步骤说明"
              href="/help/student-verification"
            />
            <RowLink
              icon={<Lock className="size-5" />}
              title="认证与隐私说明"
              description="不收集姓名、学号、证件照"
              href="/help/student-verification#privacy"
            />
          </div>

          {primaryEntry ? (
            <Button type="button" className="mt-6 min-h-12 w-full rounded-[14px] text-[15px]" onClick={primaryEntry.onClick}>
              {primaryEntry.label}
            </Button>
          ) : null}
        </div>
      ) : step === "method" ? (
        <div key="method" className="step-enter mt-4 grid gap-3">
          <p className="text-sm leading-6 text-muted-foreground">
            Public Beta 当前只开放广外在校生认证。校友、教职人员等历史认证继续有效，新的申请入口暂未开放。
          </p>
          <RowLink
            icon={<FileCheck2 className="size-5" />}
            title="学信网在线验证码"
            description="推荐 · 输入《教育部学籍在线验证报告》上的 16 位验证码，人工核验"
            trailing={<span className="flex items-center gap-1 text-xs font-bold text-primary">推荐<ChevronRight className="size-4" /></span>}
            onClick={() => go("submit")}
          />
          <RowLink
            icon={<ShieldCheck className="size-5" />}
            title="学校统一身份登录"
            description="暂未开放"
            trailing={<span className="text-xs text-muted-foreground">暂未开放</span>}
            disabled
          />
          <RowLink
            icon={<Lock className="size-5" />}
            title="上传学生证或证件照"
            description="为保护隐私，平台不收集证件照片"
            trailing={<span className="text-xs text-muted-foreground">不支持</span>}
            disabled
          />
        </div>
      ) : step === "submit" ? (
        <div key="submit" className="step-enter mt-4 grid gap-4">
          {needsChanges ? (
            <p className="rounded-[14px] border border-kapok/30 bg-kapok/10 p-3 text-sm leading-6 text-foreground">
              <b>审核说明：</b>{latest?.reviewNote || "请使用新的有效报告验证码重新提交。"}
            </p>
          ) : null}
          <ol className="grid gap-3">
            <li className="flex gap-3 rounded-[16px] bg-card p-4">
              <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">1</span>
              <div className="min-w-0">
                <p className="text-sm font-bold">打开学信网，申请《教育部学籍在线验证报告》</p>
                <Link href="/help/student-verification" className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-primary">
                  查看图文步骤 <ExternalLink className="size-3.5" />
                </Link>
              </div>
            </li>
            <li className="flex gap-3 rounded-[16px] bg-card p-4">
              <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">2</span>
              <p className="text-sm font-bold">复制报告上的 16 位在线验证码</p>
            </li>
            <li className="grid gap-3 rounded-[16px] bg-card p-4">
              <div className="flex gap-3">
                <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">3</span>
                <p className="text-sm font-bold">粘贴到这里提交</p>
              </div>
              <div className="flex gap-2">
                <Input
                  aria-label="学信网 16 位在线验证码"
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={64}
                  value={chsiCode}
                  placeholder="请输入 16 位验证码"
                  aria-invalid={Boolean(chsiInputError)}
                  aria-describedby="chsi-code-help"
                  className="num min-h-12 flex-1 text-base tracking-wider"
                  onChange={(event) => setChsiCode(event.target.value)}
                />
                <Button type="button" variant="outline" className="min-h-12 shrink-0 px-3" onClick={pasteCode} aria-label="从剪贴板粘贴">
                  <ClipboardPaste className="size-4" />
                </Button>
              </div>
              <p
                id="chsi-code-help"
                className={chsiInputError ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
              >
                {chsiInputError || (isValidChsiCode(chsiCode)
                  ? "格式正确，可以提交。"
                  : "复制时带入的空格或连字符会自动去掉，字母会统一转为大写。")}
              </p>
            </li>
          </ol>
          <div className="rounded-[14px] bg-secondary/50 p-3 text-xs leading-5 text-muted-foreground">
            <p>验证码只用于核验广外在校生身份，不长期保存原文。</p>
            <p className="mt-1">平台不会索取身份证、学生证、学号、报告 PDF、自拍、学信网密码或智慧广外密码。</p>
            <p className="mt-1">认证只证明身份属性，不构成交易或线下交往的安全担保。</p>
          </div>
          <Button
            type="button"
            className="min-h-12 rounded-[14px] text-[15px]"
            disabled={submitChsi.isPending || !isValidChsiCode(chsiCode) || pending}
            onClick={() => submitChsi.mutate()}
          >
            {submitChsi.isPending ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {pending ? "审核中" : needsChanges ? "重新提交认证" : "提交在校生认证"}
          </Button>
        </div>
      ) : (
        <div key="result" className="step-enter mt-4 grid gap-4">
          <section className="rounded-[18px] bg-card p-5 text-center">
            {status === "approved" ? (
              <CheckCircle2 className="mx-auto size-10 text-primary" />
            ) : (
              <Clock3 className="mx-auto size-10 text-primary" />
            )}
            <h2 className="mt-3 text-lg font-bold">
              {status === "approved" ? "认证已通过" : needsChanges ? "需要补充材料" : pending ? "正在人工审核" : "还没有提交认证"}
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {status === "approved"
                ? "花章已经出现在你的昵称旁。"
                : needsChanges
                  ? latest?.reviewNote || "请按说明重新提交新的验证码。"
                  : pending
                    ? "审核人员会在学信网官方页面核对，结果会通过站内通知告诉你。"
                    : "从第一步开始提交就好。"}
            </p>
          </section>
          <ol className="grid gap-0 rounded-[18px] bg-card p-4">
            {[
              { label: "提交验证码", done: Boolean(latest?.submittedAt) || status === "approved", time: formatDate(latest?.submittedAt ?? null) },
              { label: "人工核验", done: status === "approved" || needsChanges, time: "" },
              { label: status === "approved" ? "认证通过" : "通知结果", done: status === "approved", time: formatDate(latest?.verifiedAt ?? null) },
            ].map((item, index, list) => (
              <li key={item.label} className="relative flex gap-3 pb-4 last:pb-0">
                {index < list.length - 1 ? (
                  <span className={cn("absolute left-[11px] top-6 h-[calc(100%-1rem)] w-0.5", item.done ? "bg-primary/50" : "bg-border")} aria-hidden />
                ) : null}
                <span className={cn("relative grid size-6 shrink-0 place-items-center rounded-full border-2", item.done ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}>
                  {item.done ? <CheckCircle2 className="size-3.5" /> : null}
                </span>
                <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                  <span className={cn("text-sm", item.done ? "font-bold" : "text-muted-foreground")}>{item.label}</span>
                  {item.time ? <span className="num text-xs text-muted-foreground">{item.time}</span> : null}
                </div>
              </li>
            ))}
          </ol>
          {needsChanges ? (
            <Button type="button" className="min-h-12 rounded-[14px]" onClick={() => go("submit")}>按说明重新提交</Button>
          ) : (
            <Button asChild variant="outline" className="min-h-12 rounded-[14px]">
              <Link href="/me/badges">回到身份与成就</Link>
            </Button>
          )}
        </div>
      )}
      {notice ? (
        <p role="status" className="mt-4 rounded-[13px] bg-primary/10 p-3 text-sm text-primary">
          {notice}
        </p>
      ) : null}
    </main>
  );
}
