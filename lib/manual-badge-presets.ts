/**
 * Manual badge definitions may only pick from these fixed icon / style
 * presets. Admins cannot supply arbitrary HTML, CSS, SVG or JS, so a crafted
 * badge definition can never inject markup into the client.
 */

export const MANUAL_BADGE_ICON_PRESETS = [
  "award",
  "star",
  "medal",
  "trophy",
  "heart",
  "sparkles",
  "shield-check",
  "users",
  "graduation-cap",
  "hand-heart",
] as const;

export type ManualBadgeIconPreset =
  (typeof MANUAL_BADGE_ICON_PRESETS)[number];

export const MANUAL_BADGE_STYLE_PRESETS = [
  "sky",
  "emerald",
  "amber",
  "violet",
  "rose",
  "slate",
] as const;

export type ManualBadgeStylePreset =
  (typeof MANUAL_BADGE_STYLE_PRESETS)[number];

export const manualBadgeIconLabels: Record<ManualBadgeIconPreset, string> = {
  award: "奖章",
  star: "星星",
  medal: "奖牌",
  trophy: "奖杯",
  heart: "爱心",
  sparkles: "闪耀",
  "shield-check": "认证盾",
  users: "群体",
  "graduation-cap": "学士帽",
  "hand-heart": "援手",
};

export const manualBadgeStyleLabels: Record<ManualBadgeStylePreset, string> = {
  sky: "天青",
  emerald: "青绿",
  amber: "琥珀",
  violet: "紫罗兰",
  rose: "玫红",
  slate: "岩灰",
};

export function isManualBadgeIcon(value: unknown): value is ManualBadgeIconPreset {
  return (
    typeof value === "string" &&
    (MANUAL_BADGE_ICON_PRESETS as readonly string[]).includes(value)
  );
}

export function isManualBadgeStyle(
  value: unknown,
): value is ManualBadgeStylePreset {
  return (
    typeof value === "string" &&
    (MANUAL_BADGE_STYLE_PRESETS as readonly string[]).includes(value)
  );
}

/** Manual badge definition ids are namespaced to keep them distinct from system badges. */
export function toManualBadgeId(key: string) {
  const clean = key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return clean ? `manual-${clean}` : null;
}
