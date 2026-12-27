import {
  isInCampusTimeWindow,
  shanghaiParts,
  shanghaiWallClockToDate,
  type CampusTimeWindow,
} from "./campus-time";

export const CAMPUS_HELP_CATEGORIES = [
  "帮带物品",
  "取送物品",
  "帮拿快递",
  "临时借用",
  "帮带雨伞",
  "帮买帮带",
  "其它校园互助",
] as const;
export type CampusHelpCategory = (typeof CAMPUS_HELP_CATEGORIES)[number];

export const CAMPUS_HELP_URGENCIES = [
  "不着急",
  "今天",
  "尽快",
  "30分钟内",
] as const;
export type CampusHelpUrgency = (typeof CAMPUS_HELP_URGENCIES)[number];

export const BUDDY_CATEGORIES = [
  "吃饭",
  "运动",
  "电影",
  "Citywalk",
  "桌游",
  "摄影",
  "自习",
  "看展演出",
  "逛街",
  "语言交换",
  "旅行周边",
  "随便走走",
  "其他",
] as const;
export type BuddyCategory = (typeof BUDDY_CATEGORIES)[number];

export const BUDDY_DISCOVERY_WINDOWS = [
  { key: "recruiting", label: "正在招募" },
  { key: "today", label: "今天" },
  { key: "tonight", label: "今晚" },
  { key: "tomorrow", label: "明天" },
  { key: "weekend", label: "本周末" },
] as const;

export function helpDeadlineForUrgency(
  urgency: CampusHelpUrgency,
  now = new Date(),
) {
  if (urgency === "30分钟内") return new Date(now.getTime() + 30 * 60_000);
  if (urgency === "尽快") return new Date(now.getTime() + 2 * 60 * 60_000);
  if (urgency === "不着急") return new Date(now.getTime() + 48 * 60 * 60_000);
  const parts = shanghaiParts(now);
  return shanghaiWallClockToDate({
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: 23,
    minute: 59,
  });
}

export function normalizeHelpCategory(value: unknown): CampusHelpCategory {
  if (CAMPUS_HELP_CATEGORIES.includes(value as CampusHelpCategory)) {
    return value as CampusHelpCategory;
  }
  const legacy = String(value ?? "");
  if (legacy.includes("快递")) return "帮拿快递";
  if (legacy.includes("饭") || legacy.includes("买")) return "帮买帮带";
  if (legacy.includes("送") || legacy.includes("取")) return "取送物品";
  return "其它校园互助";
}

export function normalizeHelpUrgency(value: unknown): CampusHelpUrgency {
  if (CAMPUS_HELP_URGENCIES.includes(value as CampusHelpUrgency)) {
    return value as CampusHelpUrgency;
  }
  const legacy = String(value ?? "");
  if (legacy.includes("很急") || legacy.includes("紧急")) return "30分钟内";
  if (legacy.includes("较急") || legacy.includes("尽快")) return "尽快";
  if (legacy.includes("不急")) return "不着急";
  return "今天";
}

export function normalizeBuddyCategory(value: unknown): BuddyCategory {
  if (BUDDY_CATEGORIES.includes(value as BuddyCategory)) return value as BuddyCategory;
  const legacy = String(value ?? "");
  if (legacy.includes("饭")) return "吃饭";
  if (legacy.includes("运动") || legacy.includes("跑")) return "运动";
  if (legacy.includes("摄影") || legacy.includes("拍照")) return "摄影";
  if (legacy.includes("学习") || legacy.includes("图书馆") || legacy.includes("自习")) {
    return "自习";
  }
  if (legacy.includes("语言")) return "语言交换";
  return "其他";
}

export function offlineRewardDisclaimer(reward: string) {
  return reward.trim()
    ? `酬谢说明：${reward.trim()}。由双方线下自行约定，平台不收款、不托管、不担保。`
    : "本次为无偿互助；平台不处理付款，也不提供担保或赔付。";
}

const TERMINAL_CAMPUS_REAL_LIFE_STATUSES = new Set([
  "已完成",
  "已取消",
  "已过期",
  "已关闭",
  "已停止",
  "已结束",
  "completed",
  "cancelled",
  "expired",
  "closed",
  "stopped",
]);

function recordText(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

/** Shared discovery guard for search, Campus Now and mock/API parity. */
export function isCampusRealLifeDiscoverable(input: {
  type: string;
  featureData?: Record<string, unknown> | null;
  now?: Date;
}) {
  if (input.type !== "errand" && input.type !== "buddy") return true;
  const data = input.featureData ?? {};
  const status = recordText(data, "status");
  if (status && TERMINAL_CAMPUS_REAL_LIFE_STATUSES.has(status)) return false;

  const nowMs = (input.now ?? new Date()).getTime();
  const explicitExpiry = input.type === "errand"
    ? recordText(data, "expiresAt") || recordText(data, "deadline")
    : recordText(data, "endsAt") || recordText(data, "expiresAt");
  if (explicitExpiry) {
    const expiryMs = Date.parse(explicitExpiry);
    if (Number.isFinite(expiryMs) && expiryMs <= nowMs) return false;
  }
  if (input.type === "buddy" && !explicitExpiry) {
    const startsAt = Date.parse(recordText(data, "startsAt"));
    if (Number.isFinite(startsAt) && startsAt + 6 * 60 * 60_000 <= nowMs) return false;
  }
  return true;
}

export type CampusRealLifeDiscoveryFilter = {
  category?: string;
  urgency?: string;
  window?: "recruiting" | CampusTimeWindow;
};

export function matchesCampusRealLifeDiscovery(input: {
  type: "errand" | "buddy";
  featureData: Record<string, unknown>;
  filter: CampusRealLifeDiscoveryFilter;
  now?: Date;
}) {
  if (!isCampusRealLifeDiscoverable({
    type: input.type,
    featureData: input.featureData,
    now: input.now,
  })) return false;
  if (input.type === "errand") {
    const category = normalizeHelpCategory(
      input.featureData.helpType ?? input.featureData.category ?? input.featureData.taskType,
    );
    const urgency = normalizeHelpUrgency(input.featureData.urgency);
    return (!input.filter.category || input.filter.category === category) &&
      (!input.filter.urgency || input.filter.urgency === urgency);
  }
  const category = normalizeBuddyCategory(
    input.featureData.buddyType ?? input.featureData.category,
  );
  if (input.filter.category && input.filter.category !== category) return false;
  if (!input.filter.window || input.filter.window === "recruiting") return true;
  return isInCampusTimeWindow(
    typeof input.featureData.startsAt === "string" ? input.featureData.startsAt : null,
    input.filter.window,
    input.now,
  );
}
