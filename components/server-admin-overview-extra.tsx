"use client";

// C2 (polish): dependency-free operations dashboard charts for the admin
// overview. One selectable trend series keeps the chart readable at 90 days
// while the tooltip still exposes every metric for that day; retention,
// moderation SLA and content structure get their own summary cards.
// No chart library is added (see AGENTS.md: no new dependencies).

import { useState } from "react";

import { adminPostTypeColor } from "@/components/admin-polish";
import { adminPostTypeLabel } from "@/lib/management";

export type OverviewTrendPoint = {
  date: string;
  newUsers: number;
  newPosts: number;
  newComments: number;
  newLikes: number;
  dau?: number;
  reportsCreated?: number;
  casesResolved?: number;
};

export type OverviewPostTypeCount = {
  type: string;
  count: number;
};

export type OverviewRetentionCohort = {
  date: string;
  size: number;
  d1Rate: number | null;
  d7Rate: number | null;
};

export type OverviewModerationSla = {
  slaHours: number;
  avgHours: number | null;
  p50Hours: number | null;
  p90Hours: number | null;
  breachedCount: number;
  resolvedCount: number;
};

export type OverviewContentStructure = {
  byType: OverviewPostTypeCount[];
  byCircleCategory: Array<{ category: string; count: number }>;
  withMediaCount: number;
  totalCount: number;
  withMediaRatio: number | null;
};

type SeriesKey =
  | "newPosts"
  | "newComments"
  | "newLikes"
  | "newUsers"
  | "dau"
  | "reportsCreated"
  | "casesResolved";

const SERIES: Array<{ key: SeriesKey; label: string; dot: string }> = [
  { key: "newPosts", label: "发帖", dot: "#0F7A66" },
  { key: "newComments", label: "评论", dot: "#3B82F6" },
  { key: "newLikes", label: "点赞", dot: "#E8913A" },
  { key: "newUsers", label: "新用户", dot: "#6366F1" },
  { key: "dau", label: "日活", dot: "#0EA5A4" },
  { key: "reportsCreated", label: "举报", dot: "#DC2626" },
  { key: "casesResolved", label: "结案", dot: "#7C3AED" },
];

function shortDate(iso: string) {
  return iso.slice(5);
}

function seriesValue(point: OverviewTrendPoint, key: SeriesKey) {
  return Number(point[key] ?? 0);
}

function formatRate(value: number | null) {
  return value === null ? "—" : `${value.toFixed(1)}%`;
}

function formatHours(value: number | null) {
  return value === null ? "—" : `${value.toFixed(1)}h`;
}

function SummaryStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-[12px] border border-border/60 bg-secondary/40 p-3">
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
      {hint ? (
        <p className="mt-0.5 text-[10px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function AdminOverviewTrend({
  trend,
  distribution,
  retention,
  sla,
  structure,
}: {
  trend: OverviewTrendPoint[];
  distribution: OverviewPostTypeCount[];
  retention?: { cohorts: OverviewRetentionCohort[] };
  sla?: OverviewModerationSla;
  structure?: OverviewContentStructure;
}) {
  const [activeKey, setActiveKey] = useState<SeriesKey>("newPosts");
  const active = SERIES.find((series) => series.key === activeKey) ?? SERIES[0];
  const values = trend.map((point) => seriesValue(point, activeKey));
  const maxValue = Math.max(1, ...values);
  const maxType = Math.max(1, ...distribution.map((row) => row.count));
  const sortedDistribution = distribution
    .slice()
    .sort((a, b) => b.count - a.count);

  const cohorts = retention?.cohorts ?? [];
  const latestD1 = [...cohorts].reverse().find((row) => row.d1Rate !== null);
  const latestD7 = [...cohorts].reverse().find((row) => row.d7Rate !== null);
  const totalCohortSize = cohorts.reduce((sum, row) => sum + row.size, 0);
  const topCircleCategory = structure?.byCircleCategory?.[0];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1.25fr_0.75fr]">
        <section className="rounded-[16px] border border-border/70 bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">近 {trend.length} 天运营趋势</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                按北京时间自然日聚合；内容只统计已审公开数据。切换下方指标可查看曲线含义。
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-1.5">
              {SERIES.map((series) => (
                <button
                  key={series.key}
                  type="button"
                  onClick={() => setActiveKey(series.key)}
                  aria-pressed={series.key === activeKey}
                  className={`inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                    series.key === activeKey
                      ? "bg-foreground text-background"
                      : "bg-secondary text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span
                    className="size-2 rounded-full"
                    style={{ background: series.dot }}
                  />
                  {series.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative mt-5">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-6 top-0 flex flex-col justify-between"
            >
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="border-t border-dashed border-border/60" />
              ))}
            </div>
            <div className="relative flex h-36 items-end gap-[3px]">
              {trend.map((point) => {
                const value = seriesValue(point, activeKey);
                return (
                  <div
                    key={point.date}
                    className="group relative flex min-w-0 flex-1 flex-col justify-end"
                  >
                    <div className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-[8px] bg-foreground px-2 py-1 text-[10px] font-semibold leading-4 text-background opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
                      {shortDate(point.date)} · {active.label} {value}
                      <br />
                      日活 {point.dau ?? 0} · 举报 {point.reportsCreated ?? 0} · 结案{" "}
                      {point.casesResolved ?? 0}
                    </div>
                    <div
                      className="w-full rounded-t-[5px] transition-all duration-200 group-hover:opacity-100"
                      style={{
                        height: `${Math.max(3, (value / maxValue) * 100)}%`,
                        background: `${active.dot}D9`,
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1 border-t border-border/70" />
          </div>

          <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
            <span>{trend[0] ? shortDate(trend[0].date) : ""}</span>
            <span>今日</span>
            <span>
              {trend[trend.length - 1] ? shortDate(trend[trend.length - 1].date) : ""}
            </span>
          </div>
        </section>

        <section className="rounded-[16px] border border-border/70 bg-card p-5">
          <h2 className="font-semibold">内容类型与结构</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            本区间已审公开帖；颜色对应功能圈情绪色。
          </p>
          {structure ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <SummaryStat
                label="带图比例"
                value={formatRate(structure.withMediaRatio)}
                hint={`${structure.withMediaCount}/${structure.totalCount} 帖带图`}
              />
              <SummaryStat
                label="热门圈子类别"
                value={topCircleCategory?.category ?? "—"}
                hint={
                  topCircleCategory ? `${topCircleCategory.count} 帖` : "本区间暂无"
                }
              />
            </div>
          ) : null}
          <div className="mt-4 space-y-3">
            {sortedDistribution.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">本区间暂无内容。</p>
            ) : (
              sortedDistribution.map((row) => {
                const color = adminPostTypeColor(row.type);
                const pct = Math.max(2, (row.count / maxType) * 100);
                return (
                  <div key={row.type} className="group flex items-center gap-3">
                    <span className="w-16 shrink-0 text-xs font-medium text-muted-foreground">
                      {adminPostTypeLabel(row.type)}
                    </span>
                    <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full transition-all duration-300 group-hover:opacity-90"
                        style={{ width: `${pct}%`, background: color }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right text-xs font-bold tabular-nums">
                      {row.count}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-[16px] border border-border/70 bg-card p-5">
          <h2 className="font-semibold">新用户留存（近 30 天注册）</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            次日/7 日有活跃即算留存；未满相应天数的 Cohorts 显示「—」。
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <SummaryStat
              label="次日留存"
              value={formatRate(latestD1?.d1Rate ?? null)}
              hint={latestD1 ? `Cohort ${latestD1.date}` : "暂无"}
            />
            <SummaryStat
              label="7 日留存"
              value={formatRate(latestD7?.d7Rate ?? null)}
              hint={latestD7 ? `Cohort ${latestD7.date}` : "暂无"}
            />
            <SummaryStat
              label="近 30 天新用户"
              value={String(totalCohortSize)}
              hint={`${cohorts.length} 个 Cohort`}
            />
          </div>
        </section>

        <section className="rounded-[16px] border border-border/70 bg-card p-5">
          <h2 className="font-semibold">审核处置时效</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            本区间已结案案件；SLA 阈值 {sla?.slaHours ?? 48} 小时。
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <SummaryStat label="平均" value={formatHours(sla?.avgHours ?? null)} />
            <SummaryStat label="P50" value={formatHours(sla?.p50Hours ?? null)} />
            <SummaryStat label="P90" value={formatHours(sla?.p90Hours ?? null)} />
            <SummaryStat
              label="超时案件"
              value={String(sla?.breachedCount ?? 0)}
              hint={`共 ${sla?.resolvedCount ?? 0} 件结案`}
            />
          </div>
        </section>
      </div>
    </div>
  );
}