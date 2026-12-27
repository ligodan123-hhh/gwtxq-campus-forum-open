import { BadgeGlyph } from "@/components/badge-glyph";
import {
  badgeSupportsLevels,
  getBadgeAssetSet,
} from "@/lib/badge-assets";
import type { BadgeCategory, BadgeKind } from "@/lib/badges";
import { cn } from "@/lib/utils";

export type BadgeVisualState =
  | "locked"
  | "progress"
  | "active"
  | "expiring"
  | "expired"
  | "revoked";

const levelTone = {
  0: { edge: "#9AA7AD", soft: "#E9EEF0" },
  1: { edge: "#A6BEB7", soft: "#E7F0EC" },
  2: { edge: "#16A77A", soft: "#DDF5EC" },
  3: { edge: "#3EABD2", soft: "#E1F5FB" },
  4: { edge: "#D89A2E", soft: "#FFF1CF" },
  5: { edge: "#7656D8", soft: "#EEEAFE" },
} as const;

const HONOR_BADGES = new Set(["quality-contributor", "founding-member"]);

function stateLabel({
  badgeId,
  kind,
  level,
  state,
  percent,
}: {
  badgeId: string;
  kind: BadgeKind;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  state: BadgeVisualState;
  percent: number;
}) {
  if (state === "locked") return "未解锁";
  if (state === "progress") return `${Math.round(percent)}%`;
  if (state === "expiring") return "即将到期";
  if (state === "expired") return "已失效";
  if (state === "revoked") return "已撤销";
  if (badgeSupportsLevels(badgeId) && level > 0) return `Lv.${level}`;
  if (kind === "certification") return "已认证";
  if (kind === "role") return "角色";
  if (kind === "functional")
    return badgeId === "circle-create-access" ? "资格" : "有效";
  if (HONOR_BADGES.has(badgeId)) return "荣誉";
  return "已获得";
}

function LegacyMedallionFrame({
  certification,
  role,
  achievement,
  tone,
  level,
}: {
  certification: boolean;
  role: boolean;
  achievement: boolean;
  tone: (typeof levelTone)[keyof typeof levelTone];
  level: number;
}) {
  if (certification) {
    return (
      <>
        <circle
          cx="50"
          cy="50"
          r="43"
          fill={tone.soft}
          stroke="#49BDE2"
          strokeWidth="4"
        />
        <circle
          cx="50"
          cy="50"
          r="37"
          fill="white"
          stroke="#16A77A"
          strokeWidth="2"
          strokeDasharray="3 3"
        />
      </>
    );
  }
  if (role) {
    return (
      <>
        <path
          d="M23 12h54v58L50 91 23 70V12Z"
          fill={tone.soft}
          stroke={tone.edge}
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path
          d="m23 64-10 9 17 5M77 64l10 9-17 5"
          fill="none"
          stroke={tone.edge}
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <circle cx="50" cy="48" r="29" fill="white" />
      </>
    );
  }
  if (achievement) {
    return (
      <>
        <path
          d="M50 5 62 15l16-1 8 14 10 12-7 15 1 16-15 7-11 12-14-6-14 6-11-12-15-7 1-16-7-15 10-12 8-14 16 1L50 5Z"
          fill={tone.soft}
          stroke={tone.edge}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <circle cx="50" cy="49" r="31" fill="white" />
      </>
    );
  }
  return (
    <>
      <circle
        cx="50"
        cy="50"
        r="43"
        fill={tone.soft}
        stroke={tone.edge}
        strokeWidth={level >= 4 ? 5 : 3}
      />
      <circle
        cx="50"
        cy="50"
        r="34"
        fill="white"
        stroke={tone.edge}
        strokeWidth="1.5"
        opacity=".98"
      />
    </>
  );
}

export function BadgeMedallion({
  badgeId,
  name,
  category,
  kind = "growth",
  level,
  earned,
  percent,
  state,
  className,
}: {
  badgeId: string;
  name: string;
  category: BadgeCategory;
  kind?: BadgeKind;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  earned: boolean;
  percent: number;
  state?: BadgeVisualState;
  className?: string;
}) {
  const progress = Math.max(0, Math.min(100, percent));
  const visualState =
    state ?? (earned ? "active" : progress > 0 ? "progress" : "locked");
  const tone = levelTone[earned ? level : 0];
  const asset = getBadgeAssetSet(badgeId);
  const levelled = badgeSupportsLevels(badgeId);
  const label = stateLabel({
    badgeId,
    kind,
    level,
    state: visualState,
    percent: progress,
  });
  const ring = 2 * Math.PI * 45;
  const inactive =
    visualState === "locked" ||
    visualState === "expired" ||
    visualState === "revoked";

  return (
    <span
      className={cn("relative block size-[76px] shrink-0", className)}
      aria-label={`${name}徽章，${label}`}
      data-badge-id={badgeId}
      data-badge-state={visualState}
      data-badge-asset={asset ? "v2" : "legacy"}
    >
      {asset ? (
        <>
          <BadgeGlyph
            badgeId={badgeId}
            name={name}
            decorative
            scale="large"
            className={cn(
              "absolute inset-[2%] size-[96%] transition",
              inactive && "grayscale opacity-45",
              visualState === "progress" && "opacity-75 saturate-75",
              visualState === "expiring" &&
                "drop-shadow-[0_0_5px_rgba(217,145,35,.28)]",
              visualState === "active" &&
                levelled &&
                level === 5 &&
                "motion-safe:animate-[pulse_3.2s_ease-in-out_infinite]",
            )}
          />
          <svg
            viewBox="0 0 100 100"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
          >
            {levelled && earned && level > 0 ? (
              <>
                <circle
                  cx="50"
                  cy="50"
                  r="46"
                  fill="none"
                  stroke={tone.soft}
                  strokeWidth={level >= 4 ? 5 : 4}
                  opacity=".9"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={level >= 2 ? "43.5" : "45"}
                  fill="none"
                  stroke={tone.edge}
                  strokeWidth={level >= 4 ? 2.6 : 2}
                  opacity=".96"
                />
              </>
            ) : null}
            {visualState === "progress" ? (
              <>
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  opacity=".13"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  fill="none"
                  stroke="#16A77A"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={ring}
                  strokeDashoffset={ring * (1 - progress / 100)}
                  transform="rotate(-90 50 50)"
                />
              </>
            ) : null}
          </svg>
          {visualState === "expiring" ? (
            <span className="absolute right-[7%] top-[7%] size-2.5 rounded-full border-2 border-background bg-amber-500 shadow-sm" />
          ) : null}
        </>
      ) : (
        <>
          <svg
            viewBox="0 0 100 100"
            aria-hidden="true"
            className={cn(
              "size-full overflow-visible",
              inactive && "grayscale opacity-70",
            )}
          >
            <LegacyMedallionFrame
              certification={kind === "certification"}
              role={kind === "role"}
              achievement={kind === "achievement"}
              tone={tone}
              level={level}
            />
            <circle
              cx="50"
              cy="50"
              r="43"
              fill="none"
              stroke={tone.edge}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={ring}
              strokeDashoffset={ring * (1 - progress / 100)}
              transform="rotate(-90 50 50)"
            />
          </svg>
          <BadgeGlyph
            badgeId={badgeId}
            name={name}
            decorative
            className="absolute left-1/2 top-1/2 size-[46px] -translate-x-1/2 -translate-y-1/2"
          />
        </>
      )}

      <span
        className={cn(
          "absolute -bottom-1 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-[7px] border border-background px-1.5 py-0.5 text-[9px] font-black shadow-sm",
          visualState === "active" && "bg-foreground text-background",
          visualState === "progress" && "bg-primary text-primary-foreground",
          visualState === "expiring" && "bg-amber-500 text-white",
          (visualState === "locked" || visualState === "expired") &&
            "bg-secondary text-muted-foreground",
          visualState === "revoked" && "bg-destructive text-destructive-foreground",
        )}
      >
        {label}
      </span>
    </span>
  );
}
