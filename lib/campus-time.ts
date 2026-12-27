export const CAMPUS_TIME_ZONE = "Asia/Shanghai";
export type CampusTimeWindow = "today" | "tonight" | "tomorrow" | "weekend";

type ShanghaiParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
};

const weekdayIndex: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function shanghaiParts(value: Date): ShanghaiParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: CAMPUS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(value)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: weekdayIndex[parts.weekday] ?? 0,
  };
}

export function shanghaiWallClockToDate(input: {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
}) {
  return new Date(
    Date.UTC(
      input.year,
      input.month - 1,
      input.day,
      input.hour ?? 0,
      input.minute ?? 0,
    ) -
      8 * 60 * 60_000,
  );
}

function shanghaiDayOffset(now: Date, offset: number, hour = 0, minute = 0) {
  const current = shanghaiParts(now);
  const wall = new Date(Date.UTC(current.year, current.month - 1, current.day + offset));
  return shanghaiWallClockToDate({
    year: wall.getUTCFullYear(),
    month: wall.getUTCMonth() + 1,
    day: wall.getUTCDate(),
    hour,
    minute,
  });
}

function padCampusPart(value: number) {
  return String(value).padStart(2, "0");
}

export function campusDateKey(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = shanghaiParts(date);
  return `${parts.year}-${padCampusPart(parts.month)}-${padCampusPart(parts.day)}`;
}

export function isCampusDateInput(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  const wallClock = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day)),
  );
  return (
    wallClock.getUTCFullYear() === Number(year) &&
    wallClock.getUTCMonth() === Number(month) - 1 &&
    wallClock.getUTCDate() === Number(day)
  );
}

export function campusDateInputToIso(
  value: string,
  boundary: "start" | "end" = "start",
) {
  if (!isCampusDateInput(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = shanghaiWallClockToDate({
    year,
    month,
    day,
    hour: boundary === "end" ? 23 : 0,
    minute: boundary === "end" ? 59 : 0,
  });
  if (boundary === "end") date.setUTCSeconds(59, 999);
  return date.toISOString();
}

export function isoToCampusDateInput(value: string | Date | null | undefined) {
  if (!value) return "";
  return campusDateKey(value) ?? "";
}

export function campusDayRange(now = new Date()) {
  return {
    start: shanghaiDayOffset(now, 0),
    end: shanghaiDayOffset(now, 1),
  };
}

export function campusWeekRange(now = new Date()) {
  const weekday = shanghaiParts(now).weekday;
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const start = shanghaiDayOffset(now, mondayOffset);
  return {
    key: campusDateKey(start)!,
    start,
    end: new Date(start.getTime() + 7 * 24 * 60 * 60_000),
  };
}

export function longestCampusStreak(values: Date[]) {
  const days = [
    ...new Set(
      values
        .map(campusDateKey)
        .filter((value): value is string => Boolean(value)),
    ),
  ].sort();
  let best = 0;
  let current = 0;
  let previous = Number.NaN;
  for (const day of days) {
    const value = Date.parse(`${day}T00:00:00.000Z`) / 86_400_000;
    current = value === previous + 1 ? current + 1 : 1;
    best = Math.max(best, current);
    previous = value;
  }
  return best;
}

export function campusTimeRange(window: CampusTimeWindow, now = new Date()) {
  const current = shanghaiParts(now);
  if (window === "today") {
    return campusDayRange(now);
  }
  if (window === "tonight") {
    return {
      start: shanghaiDayOffset(now, 0, 18),
      end: shanghaiDayOffset(now, 1, 3),
    };
  }
  if (window === "tomorrow") {
    return { start: shanghaiDayOffset(now, 1), end: shanghaiDayOffset(now, 2) };
  }
  const saturdayOffset =
    current.weekday === 6 ? 0 : current.weekday === 0 ? -1 : 6 - current.weekday;
  const mondayOffset = current.weekday === 0 ? 1 : 8 - current.weekday;
  return {
    start: shanghaiDayOffset(now, saturdayOffset),
    end: shanghaiDayOffset(now, mondayOffset),
  };
}

export function isInCampusTimeWindow(
  startsAt: string | Date | null | undefined,
  window: CampusTimeWindow,
  now = new Date(),
) {
  if (!startsAt) return false;
  const candidate = startsAt instanceof Date ? startsAt : new Date(startsAt);
  if (Number.isNaN(candidate.getTime())) return false;
  const range = campusTimeRange(window, now);
  return candidate >= range.start && candidate < range.end;
}

export function shanghaiLocalInputToIso(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const wallClock = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)),
  );
  if (
    wallClock.getUTCFullYear() !== Number(year) ||
    wallClock.getUTCMonth() !== Number(month) - 1 ||
    wallClock.getUTCDate() !== Number(day) ||
    wallClock.getUTCHours() !== Number(hour) ||
    wallClock.getUTCMinutes() !== Number(minute)
  ) {
    return null;
  }
  return new Date(wallClock.getTime() - 8 * 60 * 60_000).toISOString();
}

export function isoToShanghaiLocalInput(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = shanghaiParts(date);
  const pad = (input: number) => String(input).padStart(2, "0");
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function campusPresetLocalInput(window: CampusTimeWindow, now = new Date()) {
  const range = campusTimeRange(window, now);
  const preferred =
    window === "today"
      ? shanghaiDayOffset(now, 0, 16)
      : window === "tomorrow"
        ? shanghaiDayOffset(now, 1, 10)
        : window === "weekend"
          ? new Date(range.start.getTime() + 10 * 60 * 60_000)
          : range.start;
  const earliestUsefulStart = new Date(now.getTime() + 60 * 60_000);
  let start = preferred > earliestUsefulStart ? preferred : earliestUsefulStart;
  if (window === "weekend" && start >= range.end) {
    const nextWeekend = campusTimeRange(
      "weekend",
      new Date(range.end.getTime() + 12 * 60 * 60_000),
    );
    start = new Date(nextWeekend.start.getTime() + 10 * 60 * 60_000);
  }
  return isoToShanghaiLocalInput(start.toISOString());
}

export function formatCampusDateTime(value: string | Date | null | undefined) {
  if (!value) return "时间待定";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return typeof value === "string" ? value : "时间待定";
  }
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: CAMPUS_TIME_ZONE,
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
