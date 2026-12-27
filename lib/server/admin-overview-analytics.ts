import { sql } from "drizzle-orm";

import { getDatabase, withDatabaseReadRetry } from "@/lib/server/db/client";

// C2 (polish): additive operational analytics for GET /api/admin/overview.
// Every series is bucketed by Asia/Shanghai natural days so the cards, the
// trend chart and the copy ("按自然日聚合（北京时间）") finally agree.
// No new tables, no cron: all numbers are read from existing rows.

export const SHANGHAI_TIME_ZONE = "Asia/Shanghai";
const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1_000;
const DAY_MS = 24 * 60 * 60 * 1_000;
const RETENTION_COHORT_DAYS = 30;
/** Cases resolved later than this count as SLA breaches in the overview. */
export const MODERATION_SLA_HOURS = 48;

function rowsFrom<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows?: unknown[] }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

function numeric(value: unknown) {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function optionalNumeric(value: unknown) {
  if (value === null || value === undefined) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/** Midnight of the Asia/Shanghai calendar day that contains `date`. */
export function startOfShanghaiDay(date: Date) {
  const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS);
  const midnightUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
  return new Date(midnightUtc - SHANGHAI_OFFSET_MS);
}

/** `YYYY-MM-DD` of the Asia/Shanghai calendar day of a timestamp. */
export function shanghaiDayKey(value: unknown) {
  const date = value instanceof Date ? value : new Date(value as string);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() + SHANGHAI_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

export function buildShanghaiDayKeys(start: Date, days: number) {
  return Array.from({ length: days }, (_, index) =>
    shanghaiDayKey(new Date(start.getTime() + index * DAY_MS)),
  );
}

export type AdminOverviewTrendRow = {
  date: string;
  newUsers: number;
  newPosts: number;
  newComments: number;
  newLikes: number;
  dau: number;
  reportsCreated: number;
  casesResolved: number;
};

export type AdminOverviewRetentionCohort = {
  date: string;
  size: number;
  d1Rate: number | null;
  d7Rate: number | null;
};

export type AdminOverviewModerationSla = {
  slaHours: number;
  avgHours: number | null;
  p50Hours: number | null;
  p90Hours: number | null;
  breachedCount: number;
  resolvedCount: number;
};

export type AdminOverviewContentStructure = {
  byType: Array<{ type: string; count: number }>;
  byCircleCategory: Array<{ category: string; count: number }>;
  withMediaCount: number;
  totalCount: number;
  withMediaRatio: number | null;
};

export type AdminOverviewAnalytics = {
  trends: AdminOverviewTrendRow[];
  retention: { cohorts: AdminOverviewRetentionCohort[] };
  moderationSla: AdminOverviewModerationSla;
  contentStructure: AdminOverviewContentStructure;
};

type DailyCountRow = { day?: unknown; count?: unknown };

function mergeDailyCounts(rows: DailyCountRow[]) {
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = shanghaiDayKey(row.day);
    if (!key) continue;
    map.set(key, (map.get(key) ?? 0) + numeric(row.count));
  }
  return map;
}

/**
 * Collects the C2 analytics bundle for one request. All queries are read-only
 * and share the request range, except content distribution which is only
 * returned for the requested range (so a 7-day view no longer shows lifetime
 * totals).
 */
export async function collectAdminOverviewAnalytics(input: {
  rangeStart: Date;
  now: Date;
  days: number;
}): Promise<AdminOverviewAnalytics> {
  const db = getDatabase();
  const rangeStartIso = input.rangeStart.toISOString();
  const nowIso = input.now.toISOString();
  const retentionStart = new Date(
    startOfShanghaiDay(input.now).getTime() -
      (RETENTION_COHORT_DAYS - 1) * DAY_MS,
  );
  const retentionStartIso = retentionStart.toISOString();

  const [
    newUsersResult,
    newPostsResult,
    newCommentsResult,
    newLikesResult,
    dauResult,
    reportsResult,
    casesResolvedResult,
    slaResult,
    retentionResult,
    postTypeResult,
    circleCategoryResult,
    mediaRatioResult,
  ] = await withDatabaseReadRetry(async () =>
    Promise.all([
      db.execute(sql`
        select timezone(${SHANGHAI_TIME_ZONE}, created_at)::date::text as day,
               count(*)::int as count
          from users
         where created_at >= ${rangeStartIso}::timestamptz
           and created_at < ${nowIso}::timestamptz
           and lifecycle_status <> 'deleted'
         group by 1
      `),
      db.execute(sql`
        select timezone(${SHANGHAI_TIME_ZONE}, coalesce(p.published_at, p.created_at))::date::text as day,
               count(*)::int as count
          from posts p
          inner join users author on author.id = p.author_id
         where coalesce(p.published_at, p.created_at) >= ${rangeStartIso}::timestamptz
           and coalesce(p.published_at, p.created_at) < ${nowIso}::timestamptz
           and p.publication_state = 'published'
           and p.audit_status = 'approved'
           and p.moderation_visibility = 'public'
           and p.visibility = 'public'
           and p.deleted_at is null
           and author.lifecycle_status <> 'deleted'
         group by 1
      `),
      db.execute(sql`
        select timezone(${SHANGHAI_TIME_ZONE}, c.created_at)::date::text as day,
               count(*)::int as count
          from comments c
          inner join users commenter on commenter.id = c.author_id
          inner join posts p on p.id = c.post_id
         where c.created_at >= ${rangeStartIso}::timestamptz
           and c.created_at < ${nowIso}::timestamptz
           and c.audit_status = 'approved'
           and c.moderation_visibility = 'public'
           and c.deleted_at is null
           and commenter.lifecycle_status <> 'deleted'
           and p.publication_state = 'published'
           and p.audit_status = 'approved'
           and p.moderation_visibility = 'public'
           and p.visibility = 'public'
           and p.deleted_at is null
         group by 1
      `),
      db.execute(sql`
        select timezone(${SHANGHAI_TIME_ZONE}, created_at)::date::text as day,
               count(*)::int as count
          from post_likes
         where created_at >= ${rangeStartIso}::timestamptz
           and created_at < ${nowIso}::timestamptz
         group by 1
      `),
      db.execute(sql`
        select timezone(${SHANGHAI_TIME_ZONE}, minute)::date::text as day,
               count(distinct user_id)::int as count
          from activity_minute_buckets
         where minute >= ${rangeStartIso}::timestamptz
           and minute < ${nowIso}::timestamptz
         group by 1
      `),
      db.execute(sql`
        select timezone(${SHANGHAI_TIME_ZONE}, created_at)::date::text as day,
               count(*)::int as count
          from reports
         where created_at >= ${rangeStartIso}::timestamptz
           and created_at < ${nowIso}::timestamptz
         group by 1
      `),
      db.execute(sql`
        select timezone(${SHANGHAI_TIME_ZONE}, resolved_at)::date::text as day,
               count(*)::int as count
          from moderation_cases
         where resolved_at >= ${rangeStartIso}::timestamptz
           and resolved_at < ${nowIso}::timestamptz
           and status in ('actioned', 'no_violation')
         group by 1
      `),
      db.execute(sql`
        with resolved as (
          select extract(epoch from (resolved_at - first_reported_at)) / 3600 as hours
            from moderation_cases
           where resolved_at >= ${rangeStartIso}::timestamptz
             and resolved_at < ${nowIso}::timestamptz
             and status in ('actioned', 'no_violation')
             and first_reported_at is not null
        )
        select avg(hours)::float as "avgHours",
               percentile_cont(0.5) within group (order by hours)::float as "p50Hours",
               percentile_cont(0.9) within group (order by hours)::float as "p90Hours",
               count(*)::int as "resolvedCount",
               count(*) filter (where hours > ${MODERATION_SLA_HOURS})::int as "breachedCount"
          from resolved
      `),
      db.execute(sql`
        with cohorts as (
          select timezone(${SHANGHAI_TIME_ZONE}, u.created_at)::date as cohort,
                 count(*)::int as size
            from users u
           where u.created_at >= ${retentionStartIso}::timestamptz
             and u.created_at < ${nowIso}::timestamptz
             and u.lifecycle_status <> 'deleted'
           group by 1
        ),
        members as (
          select u.id, timezone(${SHANGHAI_TIME_ZONE}, u.created_at)::date as cohort
            from users u
           where u.created_at >= ${retentionStartIso}::timestamptz
             and u.created_at < ${nowIso}::timestamptz
             and u.lifecycle_status <> 'deleted'
        ),
        active_days as (
          select b.user_id, timezone(${SHANGHAI_TIME_ZONE}, b.minute)::date as day
            from activity_minute_buckets b
           where b.minute >= ${retentionStartIso}::timestamptz
             and b.minute < ${nowIso}::timestamptz
           group by 1, 2
        )
        select c.cohort::text as day,
               c.size,
               count(distinct case when a.day = c.cohort + 1 then a.user_id end)::int as d1,
               count(distinct case when a.day = c.cohort + 7 then a.user_id end)::int as d7
          from cohorts c
          left join members m on m.cohort = c.cohort
          left join active_days a on a.user_id = m.id
         group by 1, 2
         order by 1
      `),
      db.execute(sql`
        select p.type as type, count(*)::int as count
          from posts p
          inner join users author on author.id = p.author_id
         where coalesce(p.published_at, p.created_at) >= ${rangeStartIso}::timestamptz
           and coalesce(p.published_at, p.created_at) < ${nowIso}::timestamptz
           and p.publication_state = 'published'
           and p.audit_status = 'approved'
           and p.moderation_visibility = 'public'
           and p.visibility = 'public'
           and p.deleted_at is null
           and author.lifecycle_status <> 'deleted'
         group by 1
         order by 2 desc
      `),
      db.execute(sql`
        select coalesce(circle.category, 'direct') as category, count(*)::int as count
          from posts p
          inner join users author on author.id = p.author_id
          left join circles circle on circle.id = p.circle_id
         where coalesce(p.published_at, p.created_at) >= ${rangeStartIso}::timestamptz
           and coalesce(p.published_at, p.created_at) < ${nowIso}::timestamptz
           and p.publication_state = 'published'
           and p.audit_status = 'approved'
           and p.moderation_visibility = 'public'
           and p.visibility = 'public'
           and p.deleted_at is null
           and author.lifecycle_status <> 'deleted'
         group by 1
         order by 2 desc
      `),
      db.execute(sql`
        select count(*)::int as total,
               count(*) filter (
                 where exists (
                   select 1 from post_media pm where pm.post_id = p.id
                 )
               )::int as "withMedia"
          from posts p
          inner join users author on author.id = p.author_id
         where coalesce(p.published_at, p.created_at) >= ${rangeStartIso}::timestamptz
           and coalesce(p.published_at, p.created_at) < ${nowIso}::timestamptz
           and p.publication_state = 'published'
           and p.audit_status = 'approved'
           and p.moderation_visibility = 'public'
           and p.visibility = 'public'
           and p.deleted_at is null
           and author.lifecycle_status <> 'deleted'
      `),
    ]),
  );

  const dayKeys = buildShanghaiDayKeys(input.rangeStart, input.days);
  const usersByDay = mergeDailyCounts(rowsFrom<DailyCountRow>(newUsersResult));
  const postsByDay = mergeDailyCounts(rowsFrom<DailyCountRow>(newPostsResult));
  const commentsByDay = mergeDailyCounts(
    rowsFrom<DailyCountRow>(newCommentsResult),
  );
  const likesByDay = mergeDailyCounts(rowsFrom<DailyCountRow>(newLikesResult));
  const dauByDay = mergeDailyCounts(rowsFrom<DailyCountRow>(dauResult));
  const reportsByDay = mergeDailyCounts(rowsFrom<DailyCountRow>(reportsResult));
  const casesResolvedByDay = mergeDailyCounts(
    rowsFrom<DailyCountRow>(casesResolvedResult),
  );

  const trends: AdminOverviewTrendRow[] = dayKeys.map((date) => ({
    date,
    newUsers: usersByDay.get(date) ?? 0,
    newPosts: postsByDay.get(date) ?? 0,
    newComments: commentsByDay.get(date) ?? 0,
    newLikes: likesByDay.get(date) ?? 0,
    dau: dauByDay.get(date) ?? 0,
    reportsCreated: reportsByDay.get(date) ?? 0,
    casesResolved: casesResolvedByDay.get(date) ?? 0,
  }));

  const todayKey = shanghaiDayKey(input.now);
  const cohorts = rowsFrom<{
    day?: unknown;
    size?: unknown;
    d1?: unknown;
    d7?: unknown;
  }>(retentionResult)
    .map((row) => {
      const date = shanghaiDayKey(row.day);
      const size = numeric(row.size);
      const elapsedDays = Math.round(
        (new Date(`${todayKey}T00:00:00.000Z`).getTime() -
          new Date(`${date}T00:00:00.000Z`).getTime()) /
          DAY_MS,
      );
      return {
        date,
        size,
        d1Rate:
          size > 0 && elapsedDays >= 1
            ? round1((numeric(row.d1) / size) * 100)
            : null,
        d7Rate:
          size > 0 && elapsedDays >= 7
            ? round1((numeric(row.d7) / size) * 100)
            : null,
      };
    })
    .filter((cohort) => Boolean(cohort.date));

  const [slaRow] = rowsFrom<{
    avgHours?: unknown;
    p50Hours?: unknown;
    p90Hours?: unknown;
    resolvedCount?: unknown;
    breachedCount?: unknown;
  }>(slaResult);
  const moderationSla: AdminOverviewModerationSla = {
    slaHours: MODERATION_SLA_HOURS,
    avgHours: optionalNumeric(slaRow?.avgHours),
    p50Hours: optionalNumeric(slaRow?.p50Hours),
    p90Hours: optionalNumeric(slaRow?.p90Hours),
    resolvedCount: numeric(slaRow?.resolvedCount),
    breachedCount: numeric(slaRow?.breachedCount),
  };
  if (moderationSla.avgHours !== null) {
    moderationSla.avgHours = round1(moderationSla.avgHours);
  }
  if (moderationSla.p50Hours !== null) {
    moderationSla.p50Hours = round1(moderationSla.p50Hours);
  }
  if (moderationSla.p90Hours !== null) {
    moderationSla.p90Hours = round1(moderationSla.p90Hours);
  }

  const [mediaRow] = rowsFrom<{ total?: unknown; withMedia?: unknown }>(
    mediaRatioResult,
  );
  const totalCount = numeric(mediaRow?.total);
  const withMediaCount = numeric(mediaRow?.withMedia);

  return {
    trends,
    retention: { cohorts },
    moderationSla,
    contentStructure: {
      byType: rowsFrom<{ type?: unknown; count?: unknown }>(postTypeResult).map(
        (row) => ({
          type: typeof row.type === "string" ? row.type : "unknown",
          count: numeric(row.count),
        }),
      ),
      byCircleCategory: rowsFrom<{ category?: unknown; count?: unknown }>(
        circleCategoryResult,
      ).map((row) => ({
        category: typeof row.category === "string" ? row.category : "direct",
        count: numeric(row.count),
      })),
      withMediaCount,
      totalCount,
      withMediaRatio:
        totalCount > 0 ? round1((withMediaCount / totalCount) * 100) : null,
    },
  };
}