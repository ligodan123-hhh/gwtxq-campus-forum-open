/**
 * Conversation-list timestamp formatting (2.0, WeChat convention).
 *
 * The relative-time helper in `lib/format` is for feed timestamps; the chat
 * list needs the denser WeChat shape:
 *   today        -> 14:32 (clock)
 *   yesterday    -> 昨天
 *   within week  -> 周二 / 周三
 *   older        -> 9月3日 (or 2025/9/3 across years)
 */

const DAY = 24 * 60 * 60_000;

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Compact label for the right-hand timestamp slot of a conversation row.
 */
export function formatConversationTime(input: string | Date | null | undefined): string {
  if (!input) return "";
  const date = typeof input === "string" ? new Date(input) : input;
  const time = date.getTime();
  if (Number.isNaN(time)) return "";

  const now = new Date();
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / DAY);

  if (diffDays <= 0) {
    // Today (or clock skew): HH:MM.
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
  if (diffDays === 1) return "昨天";
  if (diffDays < 7) return WEEKDAYS[date.getDay()];
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}
