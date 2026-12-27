import Link from "next/link";
import { Gem, Sparkles } from "lucide-react";

import type { MembershipTier } from "@/lib/membership";
import { cn } from "@/lib/utils";

export function MembershipMark({
  tier,
  href,
  compact = false,
  className,
}: {
  tier?: MembershipTier | null;
  href?: string;
  compact?: boolean;
  className?: string;
}) {
  if (!tier || tier === "free") return null;

  const pro = tier === "pro";
  const label = pro ? "PRO" : "PLUS";
  const description = `${label} 会员标识，仅表示订阅外观与容量权益，不代表校园身份认证、成长成就或社区权限`;
  const classes = cn(
    "relative inline-flex h-5 shrink-0 items-center justify-center gap-1 rounded-[6px] border px-1.5 text-[8px] font-black leading-none tracking-[0.08em] shadow-[inset_0_1px_0_rgb(255_255_255/.32)]",
    pro
      ? "border-violet-500/30 bg-violet-500/12 text-violet-700 dark:text-violet-300"
      : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    href && "tap-feedback after:absolute after:-inset-x-1.5 after:-inset-y-3 after:content-['']",
    className,
  );
  const content = (
    <>
      {!compact ? (
        pro ? (
          <Gem className="size-3 shrink-0" aria-hidden="true" />
        ) : (
          <Sparkles className="size-3 shrink-0" aria-hidden="true" />
        )
      ) : null}
      <span>{label}</span>
    </>
  );

  return href ? (
    <Link href={href} className={classes} aria-label={description} title={description} data-membership-tier={tier}>
      {content}
    </Link>
  ) : (
    <span className={classes} role="img" aria-label={description} title={description} data-membership-tier={tier}>
      {content}
    </span>
  );
}
