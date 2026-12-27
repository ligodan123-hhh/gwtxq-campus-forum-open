import type { ActivityPhase } from "@/lib/server/activities";

/**
 * 活动展示常量与格式化：服务端组件与客户端组件共用，
 * 避免客户端为了几个中文标签把服务端组件模块拉进 bundle。
 */
export const ACTIVITY_CATEGORY_LABELS: Record<string, string> = {
  sports: "运动",
  music: "音乐",
  study: "学习",
  volunteer: "志愿",
  career: "职业",
  social: "社交",
  other: "其他",
};

export const ACTIVITY_PHASE_LABELS: Record<ActivityPhase, string> = {
  draft: "草稿",
  pending_review: "待审核",
  rejected: "未通过",
  cancelled: "已取消",
  archived: "已归档",
  signup_open: "报名中",
  signup_closed: "报名已截止",
  ongoing: "进行中",
  ended: "已结束",
  completed: "已结束",
};

export const ACTIVITY_PHASE_TONE: Record<ActivityPhase, string> = {
  draft: "bg-muted text-muted-foreground",
  pending_review: "bg-amber-500/12 text-amber-700",
  rejected: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
  archived: "bg-muted text-muted-foreground",
  signup_open: "bg-primary/12 text-primary",
  signup_closed: "bg-secondary text-muted-foreground",
  ongoing: "bg-emerald-500/12 text-emerald-700",
  ended: "bg-muted text-muted-foreground",
  completed: "bg-muted text-muted-foreground",
};

export const SIGNUP_STATUS_LABELS: Record<string, string> = {
  confirmed: "已确认",
  waitlisted: "候补中",
  cancelled: "已取消",
  checked_in: "已签到",
  no_show: "未到场",
};

export function formatActivityTime(startAt: Date, endAt: Date): string {
  const date = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).format(startAt);
  const time = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${date} ${time.format(startAt)}–${time.format(endAt)}`;
}

export function formatActivityMinute(value: string | Date): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}