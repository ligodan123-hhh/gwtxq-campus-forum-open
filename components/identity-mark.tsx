"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Badge,
  BookMarked,
  BriefcaseBusiness,
  Clock3,
  GraduationCap,
  IdCard,
  Landmark,
  Store,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

import {
  publicIdentityStatus,
  type CampusAccessStatus,
} from "@/lib/campus-capabilities";
import type {
  IdentityMarkViewModel,
  IdentityType,
} from "@/lib/identity-recognition";
import { cn } from "@/lib/utils";

export type IdentityMarkVariant = "icon" | "status" | "detailed";

type IdentityMarkProps = {
  status?: CampusAccessStatus | null;
  /** @deprecated Use variant="icon" instead. */
  compact?: boolean;
  variant?: IdentityMarkVariant;
  className?: string;
  identity?: IdentityMarkViewModel | null;
  interactive?: boolean;
};

const identityAccent: Record<
  IdentityType,
  { text: string; soft: string; ring: string; label: string }
> = {
  student: {
    text: "text-[#1f63ad]",
    soft: "bg-[var(--tint-blue)]",
    ring: "ring-[var(--tint-blue-border)]",
    label: "广外在校生 · 已核验",
  },
  alumni: {
    text: "text-[var(--tint-teal-text)]",
    soft: "bg-[var(--tint-teal)]",
    ring: "ring-[var(--tint-teal-border)]",
    label: "校友身份已认证",
  },
  staff: {
    text: "text-[#b8861f]",
    soft: "bg-[var(--tint-gold)]",
    ring: "ring-[var(--tint-gold-border)]",
    label: "教职工身份已认证",
  },
  organization: {
    text: "text-[#c75847]",
    soft: "bg-[var(--tint-coral)]",
    ring: "ring-[var(--tint-coral-border)]",
    label: "校园组织已认证",
  },
  institution: {
    text: "text-indigo-600 dark:text-indigo-300",
    soft: "bg-indigo-500/10",
    ring: "ring-indigo-500/30",
    label: "校园机构已认证",
  },
  campus_service: {
    text: "text-violet-600 dark:text-violet-300",
    soft: "bg-violet-500/10",
    ring: "ring-violet-500/30",
    label: "校园服务商家已认证",
  },
};

const pendingAccent = {
  text: "text-amber-700 dark:text-amber-300",
  soft: "bg-amber-500/10",
  ring: "ring-amber-500/35",
};

const unverifiedAccent = {
  text: "text-muted-foreground",
  soft: "bg-secondary",
  ring: "ring-border/70",
};

const identityGlyph: Record<IdentityType, LucideIcon> = {
  student: GraduationCap,
  alumni: BookMarked,
  staff: BriefcaseBusiness,
  organization: UsersRound,
  institution: Landmark,
  campus_service: Store,
};

function VerifiedIdentitySeal({
  type,
  size = "small",
}: {
  type: IdentityType;
  size?: "small" | "medium";
}) {
  const Glyph = identityGlyph[type];
  return (
    <span
      className={cn(
        "relative inline-grid shrink-0 place-items-center text-current",
        size === "small" ? "size-[18px]" : "size-[22px]",
      )}
      aria-hidden="true"
    >
      <Badge
        className="absolute inset-0 size-full fill-current stroke-white/90"
        strokeWidth={1.7}
      />
      <Glyph
        className={cn(
          "relative z-10 text-white",
          size === "small" ? "size-[8px]" : "size-[10px]",
        )}
        strokeWidth={2.8}
      />
    </span>
  );
}

export function IdentityMark({
  status,
  identity,
  compact = false,
  variant,
  className,
  interactive = true,
}: IdentityMarkProps) {
  const resolvedVariant = variant ?? (compact ? "icon" : "status");
  const publicStatus = publicIdentityStatus(status);
  const verifiedByClaim = identity?.status === "verified";
  const verified =
    verifiedByClaim ||
    (resolvedVariant !== "icon" && publicStatus === "verified");
  const pending =
    identity?.status === "pending" || (!identity && publicStatus === "pending");
  const hiddenPublicIcon = resolvedVariant === "icon" && !verified;

  const type = identity?.type ?? "student";
  const verifiedAccent = identityAccent[type];
  const accent = verified
    ? verifiedAccent
    : pending
      ? pendingAccent
      : unverifiedAccent;
  const statusLabel = verified
    ? identity?.label || verifiedAccent.label
    : pending
      ? "认证审核中"
      : "身份待认证";
  const supportingLabel = verified
    ? identity?.shortLabel || verifiedAccent.label.replace("身份已", "")
    : pending
      ? "材料正在审核"
      : "认证用于增加公开可信度，不限制基础互动与成长徽章";

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const popoverId = useId();

  useEffect(() => {
    if (hiddenPublicIcon && open) setOpen(false);
  }, [hiddenPublicIcon, open]);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  // Public rows should stay quiet when there is no verified identity. Keep
  // this return below every hook because identity data can arrive after the
  // first render in database mode.
  if (hiddenPublicIcon) return null;

  const iconOnly = resolvedVariant === "icon";
  const detailed = resolvedVariant === "detailed";
  const markClassName = cn(
    "tap-feedback relative inline-flex shrink-0 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45",
    iconOnly
      ? "size-[18px] rounded-full"
      : "min-h-11 min-w-11 rounded-full ring-1",
    !iconOnly && accent.soft,
    !iconOnly && accent.ring,
    accent.text,
  );
  const markIcon = verified ? (
    <VerifiedIdentitySeal type={type} size={iconOnly ? "small" : "medium"} />
  ) : pending ? (
    <Clock3 className="size-[18px]" aria-hidden="true" />
  ) : (
    <IdCard className="size-[18px]" aria-hidden="true" />
  );

  return (
    <span
      ref={rootRef}
      className={cn(
        "relative inline-flex shrink-0 items-center",
        iconOnly ? "gap-0" : "gap-1.5",
        className,
      )}
      data-identity-status={verified ? "verified" : pending ? "pending" : "unverified"}
      data-identity-type={verified ? type : undefined}
    >
      {interactive ? (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={popoverId}
          aria-label={`${statusLabel}，查看说明`}
          title={statusLabel}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen((value) => !value);
          }}
          className={cn(
            markClassName,
            "pointer-events-auto",
            iconOnly && "-m-2.5 size-11",
          )}
        >
          {markIcon}
        </button>
      ) : (
        <span
          role="img"
          aria-label={statusLabel}
          title={statusLabel}
          className={cn(markClassName, "pointer-events-none")}
        >
          {markIcon}
        </span>
      )}

      {!iconOnly ? (
        <span className="min-w-0">
          <span
            className={cn(
              "block max-w-[132px] truncate text-[11px] font-semibold leading-4",
              accent.text,
            )}
          >
            {statusLabel}
          </span>
          {detailed ? (
            <span className="mt-0.5 block max-w-[220px] text-[10px] leading-4 text-muted-foreground">
              {supportingLabel}
            </span>
          ) : null}
        </span>
      ) : null}

      {interactive && open ? (
        <span
          id={popoverId}
          role="dialog"
          aria-label="身份认证详情"
          className="absolute left-1/2 top-[calc(100%+8px)] z-[120] w-[220px] max-w-[calc(100vw-24px)] -translate-x-1/2 rounded-[14px] border border-border/70 bg-popover px-3 py-2.5 text-left text-[12px] leading-5 text-foreground shadow-[0_12px_30px_rgba(15,23,42,0.16)]"
          onClick={(event) => event.stopPropagation()}
        >
          <span className="flex items-start gap-2">
            <span
              className={cn(
                "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full ring-1",
                accent.soft,
                accent.text,
                accent.ring,
              )}
            >
              {verified ? (
                <VerifiedIdentitySeal type={type} size="small" />
              ) : pending ? (
                <Clock3 className="size-3.5" />
              ) : (
                <IdCard className="size-3.5" />
              )}
            </span>
            <span className="min-w-0">
              <strong className="block font-bold">{statusLabel}</strong>
              <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">
                {supportingLabel}
              </span>
            </span>
          </span>
          <span className="mt-2 block border-t border-border/55 pt-2 text-[11px] leading-4 text-muted-foreground">
            平台已核验该账号具有相应校园身份。校园同学圈并非学校官方平台；身份认证仅证明身份属性，不代表平台为用户行为、交易或线下交往提供担保。
          </span>
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-0 size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border-l border-t border-border/70 bg-popover"
          />
        </span>
      ) : null}
    </span>
  );
}
