import { AlertCircle, CheckCircle2, GraduationCap, Info, Mail, MessagesSquare, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { BrandLockup } from "@/components/brand-lockup";
import { cn } from "@/lib/utils";

type AuthShellProps = {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
  showStaffEntry?: boolean;
};

const HIGHLIGHTS = [
  { icon: MessagesSquare, title: "校园里的真实交流", detail: "课程、二手、搭子、求助，都在同一个大厅里。" },
  { icon: GraduationCap, title: "在校生身份认证", detail: "认证后解锁圈子与更多身份标识。" },
  { icon: ShieldCheck, title: "隐私最小化", detail: "不收集身份证号，敏感内容先审后发。" },
] as const;

export function AuthShell({
  title,
  description,
  children,
  footer,
  showStaffEntry = false,
}: AuthShellProps) {
  return (
    <main
      data-auth-shell
      className="relative min-h-dvh overflow-hidden bg-background lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_15%_0%,hsl(var(--primary)/0.14),transparent_58%),radial-gradient(90%_70%_at_100%_100%,hsl(var(--primary)/0.08),transparent_60%)]"
      />

      <aside className="relative hidden flex-col justify-between px-12 py-14 lg:flex xl:px-16">
        <Link
          href="/login"
          prefetch={false}
          className="inline-flex w-fit items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandLockup priority />
        </Link>

        <div className="max-w-[26rem]">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary/80">Campus community</p>
          <h2 className="mt-4 text-[40px] font-semibold leading-[1.12] tracking-[-0.035em] text-foreground">
            把校园生活，
            <br />
            放回同学之间。
          </h2>
          <p className="mt-4 text-[15px] leading-7 text-muted-foreground">
            记录日常、找搭子、处理二手、互助答疑——一个不依赖算法推荐的校园社区。
          </p>

          <ul className="mt-9 space-y-5">
            {HIGHLIGHTS.map(({ icon: Icon, title: itemTitle, detail }) => (
              <li key={itemTitle} className="flex gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-[13px] border border-primary/15 bg-primary/8 text-primary">
                  <Icon className="size-[18px]" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{itemTitle}</span>
                  <span className="mt-0.5 block text-[13px] leading-6 text-muted-foreground">{detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-muted-foreground">校园同学圈 · 非学校官方的校园社区</p>
      </aside>

      <section className="relative flex min-h-dvh flex-col items-center justify-center px-5 py-10 sm:px-8 lg:min-h-0 lg:border-l lg:border-border/60 lg:bg-card/40 lg:px-10 lg:py-12">
        <div className="w-full max-w-[420px]">
          <div className="mb-7 flex flex-col items-center gap-2 lg:hidden">
            <Link
              href="/login"
              prefetch={false}
              className="inline-flex items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BrandLockup priority />
            </Link>
            <p className="text-xs text-muted-foreground">非学校官方的同学社区</p>
          </div>

          <div className="rounded-[26px] border border-border/70 bg-card/95 px-6 py-7 shadow-[0_30px_80px_-60px_rgba(20,48,56,0.55)] backdrop-blur-sm sm:px-8 sm:py-8">
            <header>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/8 px-2.5 py-1 text-[11px] font-medium tracking-wide text-primary">
                <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                一个账号，网页和 App 通用
              </span>
              <h1
                id="auth-page-title"
                className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.03em] text-foreground"
              >
                {title}
              </h1>
              <p className="mt-2 text-[13.5px] leading-6 text-muted-foreground">{description}</p>
            </header>

            <div className="mt-7">{children}</div>
          </div>

          {footer ? <div className="mt-6">{footer}</div> : null}

          {showStaffEntry ? (
            <div className="mt-3 text-center">
              <Link
                href="/admin/login"
                prefetch={false}
                className="inline-flex min-h-11 items-center text-[11px] tracking-wide text-muted-foreground/80 transition-colors hover:text-foreground focus-visible:rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                工作人员入口
              </Link>
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}

export function AuthLegalText({ action = "继续" }: { action?: string }) {
  return (
    <p className="text-center text-[11.5px] leading-5 text-muted-foreground">
      {action}即表示你同意
      <Link href="/terms" prefetch={false} className="mx-1 text-foreground/75 hover:text-primary hover:underline">
        用户协议
      </Link>
      、
      <Link href="/community-guidelines" prefetch={false} className="mx-1 text-foreground/75 hover:text-primary hover:underline">
        社区规范
      </Link>
      和
      <Link href="/privacy" prefetch={false} className="ml-1 text-foreground/75 hover:text-primary hover:underline">
        隐私政策
      </Link>
      。
    </p>
  );
}

type AuthFeedbackProps = {
  tone: "info" | "success" | "error";
  children: ReactNode;
  className?: string;
};

export function AuthFeedback({ tone, children, className }: AuthFeedbackProps) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "error" ? AlertCircle : Info;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
      className={cn(
        "flex items-start gap-2.5 rounded-[14px] border px-3.5 py-3 text-[13px] leading-6",
        tone === "error" && "border-destructive/20 bg-destructive/5 text-destructive",
        tone === "success" && "border-primary/20 bg-primary/[0.07] text-foreground",
        tone === "info" && "border-border/75 bg-secondary/45 text-foreground",
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function AuthEmailGuidance({ email }: { email: string }) {
  const domain = email.trim().toLowerCase().split("@").at(-1) ?? "";
  const qqMailbox = domain === "qq.com";

  return (
    <aside
      data-email-guidance
      className="flex items-start gap-2.5 rounded-[14px] border border-border/70 bg-secondary/35 px-3.5 py-3 text-xs leading-5 text-muted-foreground"
    >
      <Mail className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <div>
        <p className="font-medium text-foreground">还没看到邮件？</p>
        <p className="mt-0.5">
          {qqMailbox
            ? "如果几分钟后仍未看到邮件，请检查 QQ 邮箱的「垃圾邮件」和「订阅邮件」。"
            : "请稍等几分钟，并检查垃圾邮件文件夹；倒计时结束后可以重新发送。"}
        </p>
      </div>
    </aside>
  );
}