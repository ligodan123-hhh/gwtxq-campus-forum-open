import type { HomeFeedItem } from "@/lib/mock-data";

const MOCK_FEED_REFERENCE = Date.parse("2026-07-13T20:00:00+08:00");

function stableOffset(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash % (14 * 24 * 60 * 60 * 1000);
}

function relativeTimestamp(label: string) {
  if (label === "刚刚") return MOCK_FEED_REFERENCE;
  if (label === "置顶") return MOCK_FEED_REFERENCE - 14 * 24 * 60 * 60 * 1000;
  if (label === "昨天") return MOCK_FEED_REFERENCE - 24 * 60 * 60 * 1000;

  const minutes = label.match(/^(\d+)\s*分钟(?:前)?$/);
  if (minutes) return MOCK_FEED_REFERENCE - Number(minutes[1]) * 60 * 1000;

  const hours = label.match(/^(\d+)\s*小时(?:前)?$/);
  if (hours) return MOCK_FEED_REFERENCE - Number(hours[1]) * 60 * 60 * 1000;

  const today = label.match(/^今天\s*(\d{1,2}):(\d{2})$/);
  if (today) {
    const value = new Date(MOCK_FEED_REFERENCE);
    value.setHours(Number(today[1]), Number(today[2]), 0, 0);
    return value.getTime();
  }

  return Number.NaN;
}

export function getFeedItemTimestamp(item: HomeFeedItem) {
  const iso = item.createdAtIso ? Date.parse(item.createdAtIso) : Number.NaN;
  if (Number.isFinite(iso)) return iso;

  const local = item.detailId.startsWith("local-") ? Number(item.detailId.slice(6)) : Number.NaN;
  if (Number.isFinite(local)) return local;

  const parsedLabel = relativeTimestamp(item.createdAt);
  if (Number.isFinite(parsedLabel)) return parsedLabel;

  const parsedValue = Date.parse(item.createdAt);
  if (Number.isFinite(parsedValue)) return parsedValue;

  return MOCK_FEED_REFERENCE - stableOffset(item.detailId);
}
