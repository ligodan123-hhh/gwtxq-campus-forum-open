import {
  BadgeCheck,
  School,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import {
  accountDesignationLabels,
  type AccountDesignationType,
} from "@/lib/community-ops";
import { cn } from "@/lib/utils";

/**
 * Account designations are identity-only marks (platform official / verified
 * creator / campus institution). They never imply recommendation weight —
 * distribution grants are a separate model. Visuals use a fixed, safe style
 * preset (no staff-supplied HTML/CSS).
 */

// Stable display priority when multiple designations are active.
export const designationPriority: AccountDesignationType[] = [
  "platform_official",
  "campus_institution",
  "verified_creator",
];

const designationMeta: Record<
  AccountDesignationType,
  { Icon: LucideIcon; tone: string }
> = {
  platform_official: {
    Icon: ShieldCheck,
    // 官方标识要一眼看到：实心品牌色 + 白字，比「淡背景 + 深字」更醒目，也不抢正文。
    tone: "bg-primary text-primary-foreground ring-primary/40 shadow-[0_1px_2px_rgba(12,94,79,0.25)]",
  },
  campus_institution: {
    Icon: School,
    tone: "bg-indigo-500/10 text-indigo-600 ring-indigo-500/25 dark:text-indigo-300",
  },
  verified_creator: {
    Icon: BadgeCheck,
    tone: "bg-emerald-500/10 text-emerald-600 ring-emerald-500/25 dark:text-emerald-300",
  },
};

export function orderDesignations(
  types: AccountDesignationType[] | null | undefined,
): AccountDesignationType[] {
  if (!types?.length) return [];
  const unique = Array.from(new Set(types));
  return designationPriority.filter((type) => unique.includes(type));
}

function DesignationPill({
  type,
  iconOnly = false,
  className,
}: {
  type: AccountDesignationType;
  iconOnly?: boolean;
  className?: string;
}) {
  const { Icon, tone } = designationMeta[type];
  const label = accountDesignationLabels[type];
  return (
    <span
      data-designation={type}
      title={label}
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full ring-1",
        iconOnly ? "size-[18px] justify-center ring-transparent" : "min-h-7 px-2 text-[11px] font-bold",
        tone,
        className,
      )}
    >
      <Icon className={iconOnly ? "size-[15px]" : "size-3.5"} strokeWidth={2.2} />
      {iconOnly ? null : <span>{label}</span>}
    </span>
  );
}

/** Profile header: show every active designation with its full label. */
export function DesignationMarks({
  types,
  className,
}: {
  types: AccountDesignationType[] | null | undefined;
  className?: string;
}) {
  const ordered = orderDesignations(types);
  if (!ordered.length) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
      {ordered.map((type) => (
        <DesignationPill key={type} type={type} />
      ))}
    </span>
  );
}

/** Feed card author row: only the highest-priority designation, to stay compact. */
export function DesignationInlineMark({
  types,
  iconOnly = false,
  className,
}: {
  types: AccountDesignationType[] | null | undefined;
  iconOnly?: boolean;
  className?: string;
}) {
  const [top] = orderDesignations(types);
  if (!top) return null;
  return <DesignationPill type={top} iconOnly={iconOnly} className={className} />;
}
