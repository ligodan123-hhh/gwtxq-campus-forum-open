/**
 * Badge asset + metadata helpers (W8).
 *
 * The 27 badge definitions live on the server (`lib/badges.ts`). Their icons
 * are shared with the website under `public/badges/v2/<id>/`. The compact
 * nameplate uses SVG; larger surfaces use the website's finished WebP art.
 *
 * This module keeps the Web category labels, lifecycle semantics and the
 * "action target" mapping in one place so every badge screen reads the same
 * vocabulary.
 */
import { getApiBaseUrl } from "@/api/client";

export type BadgeLifecycle =
  | "locked"
  | "progress"
  | "active"
  | "expiring"
  | "expired"
  | "revoked";

export function badgeAssetUrl(badgeId: string, size = 18): string {
  const file = size < 24 ? "icon-small.svg" : size <= 64 ? "icon-64.webp" : size <= 128 ? "icon-128.webp" : "icon-256.webp";
  return `${getApiBaseUrl()}/badges/v2/${badgeId}/${file}`;
}

/** Seven wall filters, mirroring the Web groups. */
export const BADGE_GROUPS = [
  { key: "all", label: "全部" },
  { key: "community", label: "成长" },
  { key: "mutual-aid", label: "互助" },
  { key: "circle", label: "服务" },
  { key: "reputation", label: "共建" },
  { key: "identity", label: "荣誉" },
  { key: "role", label: "角色" },
  { key: "functional", label: "功能凭证" },
] as const;

export type BadgeGroupKey = (typeof BADGE_GROUPS)[number]["key"];

export function groupLabel(key: string): string {
  return BADGE_GROUPS.find((g) => g.key === key)?.label ?? key;
}

export const LIFECYCLE_LABEL: Record<BadgeLifecycle, string> = {
  locked: "未解锁",
  progress: "进行中",
  active: "已获得",
  expiring: "即将过期",
  expired: "已过期",
  revoked: "已撤销",
};

export function lifecycleLabel(lifecycle: string): string {
  return LIFECYCLE_LABEL[lifecycle as BadgeLifecycle] ?? lifecycle;
}

/**
 * Which app screen an action button for a badge should deep-link to.
 * Mirrors Web `resolveBadgeActionTarget` hrefs but returns native routes.
 */
export type BadgeActionRoute =
  | { screen: "Compose" }
  | { screen: "Home"; kind?: string }
  | { screen: "FeatureCircle"; featureType: string }
  | { screen: "Verification" }
  | { screen: "Circles" }
  | null;

export function badgeActionRoute(actionKind: string): BadgeActionRoute {
  switch (actionKind) {
    case "verification":
      return { screen: "Verification" };
    case "publish":
      return { screen: "Compose" };
    case "comment":
      return { screen: "Home" };
    case "activity":
      return { screen: "Home" };
    case "market":
      return { screen: "FeatureCircle", featureType: "market" };
    case "errand":
      return { screen: "FeatureCircle", featureType: "errand" };
    case "skills":
      return { screen: "FeatureCircle", featureType: "skills" };
    case "buddy":
      return { screen: "FeatureCircle", featureType: "buddy" };
    case "lost":
      return { screen: "FeatureCircle", featureType: "lost" };
    case "treehole":
      return { screen: "FeatureCircle", featureType: "treehole" };
    case "circle":
      return { screen: "Circles" };
    default:
      return null;
  }
}

export function badgeActionLabel(actionKind: string): string {
  switch (actionKind) {
    case "verification":
      return "去认证";
    case "publish":
      return "去发帖";
    case "comment":
      return "去评论";
    case "activity":
      return "去逛逛";
    case "market":
      return "去二手市场";
    case "errand":
      return "去校园跑腿";
    case "skills":
      return "去技能服务";
    case "buddy":
      return "去寻找搭子";
    case "lost":
      return "去失物招领";
    case "treehole":
      return "去树洞";
    case "circle":
      return "去圈子";
    default:
      return "知道了";
  }
}

/** Short progress text like "7/10 条" for a badge. */
export function progressText(
  current: number,
  target: number,
  unit: string,
): string {
  return `${current}/${target}${unit}`;
}
