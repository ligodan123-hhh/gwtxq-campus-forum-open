import { BadgeGlyph } from "@/components/badge-glyph";
import type { BadgeKind } from "@/lib/badges";
import { cn } from "@/lib/utils";

export type NameplateBadge = {
  id: string;
  name: string;
  kind?: BadgeKind | string;
  level?: number | null;
};

export function BadgeNameplate({
  badge,
  compact = false,
  className,
}: {
  badge: NameplateBadge;
  compact?: boolean;
  className?: string;
}) {
  const certification = badge.kind === "certification";
  const role = badge.kind === "role";

  return (
    <span
      title={`${badge.name}${badge.level ? ` · Lv.${badge.level}` : ""}`}
      role="img"
      aria-label={`成长徽章：${badge.name}${badge.level ? `，等级 ${badge.level}` : ""}`}
      data-growth-badge={badge.id}
      className={cn(
        "inline-flex max-w-full shrink-0 items-center gap-1 rounded-[8px] border px-1.5 py-0.5 text-[10px] font-bold leading-none",
        certification
          ? "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300"
          : role
            ? "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300"
            : "border-primary/20 bg-primary/8 text-primary",
        className,
      )}
    >
      <BadgeGlyph
        badgeId={badge.id}
        name={badge.name}
        decorative
        scale="small"
        className="size-3.5"
      />
      {!compact ? <span className="truncate">{badge.name}</span> : null}
      {badge.level ? <span className="tabular-nums">L{badge.level}</span> : null}
    </span>
  );
}
