import { gte, sql } from "drizzle-orm";

import { getDatabase } from "@/lib/server/db/client";
import { activityMinuteBuckets } from "@/lib/server/db/schema";

const REQUIRED_MEDIAN_DAU = 300;
const OBSERVATION_DAYS = 14;
const WINDOW_DAYS = 7;

function shanghaiDayKey(date: Date) {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export type PromotionLaunchReadiness = {
  ready: boolean;
  requiredMedianDau: number;
  observationDays: number;
  minimumRollingMedianDau: number;
  completedDays: Array<{ day: string; dau: number }>;
  checks: Array<{ key: string; label: string; ready: boolean }>;
};

export async function getPromotionLaunchReadiness(
  now = new Date(),
): Promise<PromotionLaunchReadiness> {
  const totalDays = OBSERVATION_DAYS + WINDOW_DAYS - 1;
  const latestCompletedDay = new Date(now.getTime() - 24 * 60 * 60 * 1_000);
  const dayKeys = Array.from({ length: totalDays }, (_, index) =>
    shanghaiDayKey(
      new Date(
        latestCompletedDay.getTime() -
          (totalDays - 1 - index) * 24 * 60 * 60 * 1_000,
      ),
    ),
  );
  const start = new Date(
    now.getTime() - (totalDays + 2) * 24 * 60 * 60 * 1_000,
  );
  const dayExpression = sql<string>`to_char(timezone('Asia/Shanghai', ${activityMinuteBuckets.minute}), 'YYYY-MM-DD')`;
  const rows = await getDatabase()
    .select({
      day: dayExpression,
      dau: sql<number>`count(distinct ${activityMinuteBuckets.userId})`,
    })
    .from(activityMinuteBuckets)
    .where(gte(activityMinuteBuckets.minute, start))
    .groupBy(dayExpression);
  const byDay = new Map(rows.map((row) => [row.day, Number(row.dau)]));
  const completedDays = dayKeys.map((day) => ({
    day,
    dau: byDay.get(day) ?? 0,
  }));
  const rollingMedians = Array.from({ length: OBSERVATION_DAYS }, (_, index) =>
    median(
      completedDays
        .slice(index, index + WINDOW_DAYS)
        .map((item) => item.dau),
    ),
  );
  const minimumRollingMedianDau = Math.min(...rollingMedians);
  const checks = [
    {
      key: "audience",
      label: `连续 ${OBSERVATION_DAYS} 天的七日中位 DAU 不低于 ${REQUIRED_MEDIAN_DAU}`,
      ready: minimumRollingMedianDau >= REQUIRED_MEDIAN_DAU,
    },
    {
      key: "payment",
      label: "正式支付与退款回调已验收",
      ready: process.env.PAYMENT_PROVIDER_READY === "true",
    },
    {
      key: "rules",
      label: "推广规则与广告审核规范已批准",
      ready: process.env.PROMOTION_RULES_APPROVED === "true",
    },
    {
      key: "privacy",
      label: "隐私文本与定向数据清单已批准",
      ready: process.env.PRIVACY_TEXT_APPROVED === "true",
    },
    {
      key: "antifraud",
      label: "展示反作弊监控已验收",
      ready: process.env.PROMOTION_ANTIFRAUD_READY === "true",
    },
    {
      key: "delivery",
      label: "库存预测与欠投退款流程已验收",
      ready: process.env.PROMOTION_DELIVERY_READY === "true",
    },
  ];
  return {
    ready: checks.every((check) => check.ready),
    requiredMedianDau: REQUIRED_MEDIAN_DAU,
    observationDays: OBSERVATION_DAYS,
    minimumRollingMedianDau,
    completedDays,
    checks,
  };
}
