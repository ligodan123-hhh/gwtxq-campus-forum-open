import { formatCampusDateTime } from "@/lib/campus-time";
import { isCampusRealLifeDiscoverable } from "@/lib/campus-real-life";
import type { HomeFeedItem } from "@/lib/mock-data";

export type CampusNowItem = {
  id: string;
  kind: "help" | "buddy" | "lost";
  title: string;
  summary: string;
  category: string;
  statusLabel: string;
  placeName: string;
  campus: string;
  timingLabel: string;
  dueAt: string;
  createdAt: string;
  detailHref: string;
  urgency: string;
  currentPeople: number | null;
  targetPeople: number | null;
};

type CampusNowCandidate = {
  id: string;
  type: "errand" | "buddy" | "lost";
  title: string;
  summary: string;
  featureData: Record<string, unknown>;
  placeName: string;
  campus: string;
  createdAt: string;
  detailHref: string;
  joinedCount?: number;
};

function textValue(data: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function numberValue(data: Record<string, unknown>, key: string) {
  const value = Number(data[key]);
  return Number.isFinite(value) ? value : null;
}

export function campusNowTimingLabel(kind: "help" | "buddy" | "lost", dueAt: string, now = new Date()) {
  const date = new Date(dueAt);
  if (Number.isNaN(date.getTime())) {
    return kind === "help"
      ? "时间待确认"
      : kind === "buddy"
        ? "活动时间待定"
        : "刚刚发布";
  }
  if (kind === "lost") return formatCampusDateTime(date);
  if (kind === "buddy") return formatCampusDateTime(date);
  const minutes = Math.max(0, Math.ceil((date.getTime() - now.getTime()) / 60_000));
  if (minutes <= 60) return `还剩 ${minutes} 分钟`;
  return formatCampusDateTime(date);
}

export function projectCampusNowCandidate(candidate: CampusNowCandidate, now = new Date()): CampusNowItem | null {
  if (candidate.type === "lost") {
    const createdAt = Date.parse(candidate.createdAt);
    if (!Number.isFinite(createdAt) || now.getTime() - createdAt > 7 * 86_400_000) {
      return null;
    }
  } else if (!isCampusRealLifeDiscoverable({
    type: candidate.type,
    featureData: candidate.featureData,
    now,
  })) return null;

  const kind = candidate.type === "errand"
    ? "help"
    : candidate.type === "buddy"
      ? "buddy"
      : "lost";
  const targetPeople = kind === "buddy" ? numberValue(candidate.featureData, "targetPeople") : null;
  const currentPeople = kind === "buddy"
    ? candidate.joinedCount === undefined
      ? numberValue(candidate.featureData, "currentPeople") ?? 1
      : 1 + candidate.joinedCount
    : null;
  if (targetPeople && currentPeople && currentPeople >= targetPeople) return null;
  const dueAt = kind === "help"
    ? textValue(candidate.featureData, "expiresAt", "deadline")
    : kind === "buddy"
      ? textValue(candidate.featureData, "startsAt")
      : candidate.createdAt;
  const lostKind = textValue(candidate.featureData, "kind");
  return {
    id: candidate.id,
    kind,
    title: candidate.title,
    summary: candidate.summary,
    category: kind === "help"
      ? textValue(candidate.featureData, "helpType", "category", "taskType") || "校园互助"
      : kind === "buddy"
        ? textValue(candidate.featureData, "buddyType", "category") || "找搭子"
        : textValue(candidate.featureData, "itemType", "category") || "失物招领",
    statusLabel:
      kind === "help"
        ? "等待响应"
        : kind === "buddy"
          ? "正在招募"
          : lostKind === "found"
            ? "等待认领"
            : "寻找中",
    placeName: candidate.placeName || textValue(candidate.featureData, "location") || "地点待确认",
    campus: candidate.campus,
    timingLabel:
      kind === "lost"
        ? textValue(candidate.featureData, "happenedAt") || campusNowTimingLabel(kind, dueAt, now)
        : campusNowTimingLabel(kind, dueAt, now),
    dueAt,
    createdAt: candidate.createdAt,
    detailHref: candidate.detailHref,
    urgency: kind === "help" ? textValue(candidate.featureData, "urgency") : "",
    currentPeople,
    targetPeople,
  };
}

export function sortCampusNowItems(items: CampusNowItem[], now = new Date()) {
  const nowMs = now.getTime();
  return [...items].sort((left, right) => {
    const priority = (item: CampusNowItem) => {
      const due = Date.parse(item.dueAt);
      const remainingHours = Number.isFinite(due) ? Math.max(0, (due - nowMs) / 3_600_000) : 72;
      const urgent = item.kind === "help"
        ? item.urgency === "30分钟内"
          ? 500
          : item.urgency === "尽快"
            ? 350
            : 220
        : item.kind === "lost"
          ? 180
          : 120;
      return urgent - Math.min(remainingHours, 72);
    };
    return priority(right) - priority(left) || Date.parse(right.createdAt) - Date.parse(left.createdAt);
  });
}

export function projectMockCampusNow(items: HomeFeedItem[], now = new Date()) {
  return sortCampusNowItems(
    items.flatMap((item) => {
      if (!["errand", "buddy", "lost"].includes(item.featureType ?? "")) return [];
      const functionData = "functionData" in item && item.functionData && typeof item.functionData === "object"
        ? item.functionData as Record<string, unknown>
        : {};
      const projected = projectCampusNowCandidate({
        id: item.detailId,
        type: item.featureType as "errand" | "buddy" | "lost",
        title: item.title,
        summary: item.excerpt,
        featureData: {
          ...functionData,
          status: item.status ?? functionData.status,
          expiresAt: item.expiresAt ?? functionData.expiresAt,
        },
        placeName: textValue(functionData, "location") || item.locationLabel || "",
        campus: item.campus,
        createdAt: item.createdAtIso || item.createdAt,
        detailHref: item.detailHref,
      }, now);
      return projected ? [projected] : [];
    }),
    now,
  );
}
