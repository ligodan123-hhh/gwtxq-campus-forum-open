import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function calculateAge(birthDate: string | undefined): number | null {
  if (!birthDate) return null;
  const parts = birthDate.split("-").map(Number);
  if (parts.length < 2 || parts.some((p) => !Number.isFinite(p))) return null;
  const year = parts[0];
  const month = parts[1];
  const day = parts.length >= 3 ? parts[2] : 1;
  const birth = new Date(year, month - 1, day);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  if (birth > now) return null;
  let age = now.getFullYear() - year;
  const monthDiff = now.getMonth() - (month - 1);
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < day)) {
    age--;
  }
  return age > 0 && age < 150 ? age : null;
}

export function translateStatus(status: string): string {
  const map: Record<string, string> = {
    active: "在售",
    pending: "待审核",
    open: "开放中",
    closed: "已关闭",
    expired: "已过期",
    claimed: "已认领",
    returned: "已归还",
  };
  return map[status] ?? status;
}

export function formatBirthDate(birthDate: string | undefined): string | null {
  if (!birthDate) return null;
  const parts = birthDate.split("-").map(Number);
  if (parts.length < 2 || parts.some((p) => !Number.isFinite(p))) return null;
  const year = parts[0];
  const month = parts[1];
  const day = parts.length >= 3 ? parts[2] : null;
  const now = new Date();
  if (year > now.getFullYear()) return null;
  const mm = String(month).padStart(2, "0");
  if (day) {
    const dd = String(day).padStart(2, "0");
    return `${year}-${mm}-${dd}`;
  }
  return `${year}-${mm}`;
}

export function formatRelativeTime(
  value: string | Date | undefined,
  fallback = "",
) {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  const diff = Math.max(0, Date.now() - date.getTime());
  if (diff < 60_000) return "刚刚";
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 24 * 60 * 60_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 24 * 60 * 60_000)
    return `${Math.floor(diff / 86_400_000)} 天前`;
  const now = new Date();
  if (now.getFullYear() === date.getFullYear())
    return new Intl.DateTimeFormat("zh-CN", {
      month: "numeric",
      day: "numeric",
    }).format(date);
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).format(date);
}
