import { sql } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import {
  collectAdminOverviewAnalytics,
  startOfShanghaiDay,
} from "@/lib/server/admin-overview-analytics";
import {
  getDatabase,
  withDatabaseReadRetry,
} from "@/lib/server/db/client";
import {
  activityMinuteBuckets,
  badgeLevelUnlocks,
  circles,
  comments,
  conversations,
  moderationActions,
  moderationAppeals,
  moderationCases,
  posts,
  reports,
  userBadges,
  users,
  verificationRequests,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const ALLOWED_RANGES = new Set([7, 30, 90]);

function readRange(request: Request) {
  const requested = Number(new URL(request.url).searchParams.get("days") ?? 7);
  return ALLOWED_RANGES.has(requested) ? requested : 7;
}

function numeric(value: number | string | null | undefined) {
  return Number(value ?? 0);
}

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("platform.analytics.read");
    const db = getDatabase();
    const now = new Date();
    const days = readRange(request);
    // C2: ranges are Asia/Shanghai natural days, so "近 7 天" means seven
    // complete calendar-day buckets ending today (prevents the old off-by-one
    // extra half-day bucket and makes cards/trend copy agree).
    const rangeStart = new Date(
      startOfShanghaiDay(now).getTime() - (days - 1) * 24 * 60 * 60 * 1_000,
    );
    const dayStart = new Date(now.getTime() - 24 * 60 * 60 * 1_000);
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1_000);
    const rangeStartIso = rangeStart.toISOString();
    const dayStartIso = dayStart.toISOString();
    const weekStartIso = weekStart.toISOString();
    const nowIso = now.toISOString();
    const [metrics] = await withDatabaseReadRetry(async () =>
      db.select({
        liveUsers: sql<number>`(select count(*) from ${users} where ${users.lifecycleStatus} <> 'deleted')`,
        todayNewUsers: sql<number>`(
          select count(*) from ${users}
          where ${users.createdAt} >= (date_trunc('day', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai')
            and ${users.lifecycleStatus} <> 'deleted'
        )`,
        weekNewUsers: sql<number>`(
          select count(*) from ${users}
          where ${users.createdAt} >= ${weekStartIso}::timestamptz
            and ${users.lifecycleStatus} <> 'deleted'
        )`,
        publicPublishedPosts: sql<number>`(
          select count(*) from ${posts} p
          inner join ${users} author on author.id = p.author_id
          where p.publication_state = 'published'
            and p.audit_status = 'approved'
            and p.moderation_visibility = 'public'
            and p.visibility = 'public'
            and p.deleted_at is null
            and author.lifecycle_status <> 'deleted'
        )`,
        todayPublicPosts: sql<number>`(
          select count(*) from ${posts} p
          inner join ${users} author on author.id = p.author_id
          where coalesce(p.published_at, p.created_at) >= (date_trunc('day', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai')
            and p.publication_state = 'published'
            and p.audit_status = 'approved'
            and p.moderation_visibility = 'public'
            and p.visibility = 'public'
            and p.deleted_at is null
            and author.lifecycle_status <> 'deleted'
        )`,
        publicComments: sql<number>`(
          select count(*) from ${comments} c
          inner join ${users} commenter on commenter.id = c.author_id
          inner join ${posts} p on p.id = c.post_id
          inner join ${users} author on author.id = p.author_id
          where c.audit_status = 'approved'
            and c.moderation_visibility = 'public'
            and c.deleted_at is null
            and commenter.lifecycle_status <> 'deleted'
            and p.publication_state = 'published'
            and p.audit_status = 'approved'
            and p.moderation_visibility = 'public'
            and p.visibility = 'public'
            and p.deleted_at is null
            and author.lifecycle_status <> 'deleted'
        )`,
        todayPublicComments: sql<number>`(
          select count(*) from ${comments} c
          inner join ${users} commenter on commenter.id = c.author_id
          inner join ${posts} p on p.id = c.post_id
          inner join ${users} author on author.id = p.author_id
          where c.created_at >= (date_trunc('day', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai')
            and c.audit_status = 'approved'
            and c.moderation_visibility = 'public'
            and c.deleted_at is null
            and commenter.lifecycle_status <> 'deleted'
            and p.publication_state = 'published'
            and p.audit_status = 'approved'
            and p.moderation_visibility = 'public'
            and p.visibility = 'public'
            and p.deleted_at is null
            and author.lifecycle_status <> 'deleted'
        )`,
        userCreatedCircles: sql<number>`(
          select count(*) from ${circles}
          where ${circles.ownerId} is not null
            and ${circles.legacyId} is null
            and ${circles.lifecycleStatus} = 'active'
            and ${circles.auditStatus} in ('pending', 'approved')
        )`,
        newUsers: sql<number>`(
          select count(*) from ${users}
          where ${users.createdAt} >= ${rangeStartIso}::timestamptz
            and ${users.lifecycleStatus} <> 'deleted'
        )`,
        dailyActiveUsers: sql<number>`(
          select count(distinct ${activityMinuteBuckets.userId})
          from ${activityMinuteBuckets}
          where ${activityMinuteBuckets.minute} >= ${dayStartIso}::timestamptz
        )`,
        weeklyActiveUsers: sql<number>`(
          select count(distinct ${activityMinuteBuckets.userId})
          from ${activityMinuteBuckets}
          where ${activityMinuteBuckets.minute} >= ${weekStartIso}::timestamptz
        )`,
        newPublicPosts: sql<number>`(
          select count(*) from ${posts} p
          inner join ${users} author on author.id = p.author_id
          where coalesce(p.published_at, p.created_at) >= ${rangeStartIso}::timestamptz
            and p.publication_state = 'published'
            and p.audit_status = 'approved'
            and p.moderation_visibility = 'public'
            and p.visibility = 'public'
            and p.deleted_at is null
            and author.lifecycle_status <> 'deleted'
        )`,
        newPublicComments: sql<number>`(
          select count(*) from ${comments} c
          inner join ${users} commenter on commenter.id = c.author_id
          inner join ${posts} p on p.id = c.post_id
          inner join ${users} author on author.id = p.author_id
          where c.created_at >= ${rangeStartIso}::timestamptz
            and c.audit_status = 'approved'
            and c.moderation_visibility = 'public'
            and c.deleted_at is null
            and commenter.lifecycle_status <> 'deleted'
            and p.publication_state = 'published'
            and p.audit_status = 'approved'
            and p.moderation_visibility = 'public'
            and p.visibility = 'public'
            and p.deleted_at is null
            and author.lifecycle_status <> 'deleted'
        )`,
        newConversations: sql<number>`(
          select count(*) from ${conversations}
          where ${conversations.createdAt} >= ${rangeStartIso}::timestamptz
        )`,
        verificationApplications: sql<number>`(
          select count(*) from ${verificationRequests}
          where ${verificationRequests.createdAt} >= ${rangeStartIso}::timestamptz
        )`,
        openCases: sql<number>`(
          select count(*) from ${moderationCases}
          where ${moderationCases.status} in ('open', 'in_review')
        )`,
        openAppeals: sql<number>`(
          select count(*) from ${moderationAppeals}
          where ${moderationAppeals.status} in ('submitted', 'in_review')
        )`,
        pendingVerifications: sql<number>`(
          select count(*) from ${verificationRequests}
          where ${verificationRequests.status} = 'pending'
        )`,
        activeRestrictions: sql<number>`(
          select count(*) from ${moderationActions}
          where ${moderationActions.status} = 'active'
            and ${moderationActions.actionType} in (
              'posting_restrict', 'dm_restrict', 'account_suspend', 'circle_freeze'
            )
            and (
              ${moderationActions.expiresAt} is null
              or ${moderationActions.expiresAt} > ${nowIso}::timestamptz
            )
        )`,
        reportsCreated: sql<number>`(
          select count(*) from ${reports}
          where ${reports.createdAt} >= ${rangeStartIso}::timestamptz
        )`,
        averageReportHandlingHours: sql<number | null>`(
          select avg(
            extract(epoch from (
              ${moderationCases.resolvedAt} - ${moderationCases.firstReportedAt}
            )) / 3600
          )
          from ${moderationCases}
          where ${moderationCases.resolvedAt} >= ${rangeStartIso}::timestamptz
            and ${moderationCases.status} in ('actioned', 'no_violation')
        )`,
        badgesAwarded: sql<number>`(
          select count(*) from ${userBadges}
          where ${userBadges.awardedAt} >= ${rangeStartIso}::timestamptz
            and ${userBadges.status} = 'active'
        )`,
        badgeUpgrades: sql<number>`(
          select count(*) from ${badgeLevelUnlocks}
          where ${badgeLevelUnlocks.unlockedAt} >= ${rangeStartIso}::timestamptz
            and ${badgeLevelUnlocks.revokedAt} is null
        )`,
        activeUserCreatedCircles: sql<number>`(
          select count(distinct c.id)
          from ${circles} c
          inner join ${posts} p on p.circle_id = c.id
          inner join ${users} author on author.id = p.author_id
          where c.owner_id is not null
            and c.legacy_id is null
            and c.lifecycle_status = 'active'
            and c.audit_status = 'approved'
            and coalesce(p.published_at, p.created_at) >= ${rangeStartIso}::timestamptz
            and p.publication_state = 'published'
            and p.audit_status = 'approved'
            and p.moderation_visibility = 'public'
            and p.visibility = 'public'
            and p.deleted_at is null
            and author.lifecycle_status <> 'deleted'
        )`,
      }).from(sql`(select 1) as metrics_source`),
    );

    // C2 (additive, read-only): daily engagement / DAU / report / resolution
    // series, retention cohorts, moderation SLA percentiles and content
    // structure. All bucketed by Asia/Shanghai natural days; existing fields
    // keep their original meaning so older clients stay compatible.
    const analytics = await collectAdminOverviewAnalytics({
      rangeStart,
      now,
      days,
    });
    const contentTrend = analytics.trends.map((row) => ({
      date: row.date,
      newUsers: row.newUsers,
      newPosts: row.newPosts,
      newComments: row.newComments,
      newLikes: row.newLikes,
    }));
    const postTypeDistribution = analytics.contentStructure.byType;

    return {
      range: {
        days,
        from: rangeStart.toISOString(),
        to: now.toISOString(),
      },
      product: {
        liveUsers: numeric(metrics?.liveUsers),
        totalUsers: numeric(metrics?.liveUsers),
        todayNewUsers: numeric(metrics?.todayNewUsers),
        weekNewUsers: numeric(metrics?.weekNewUsers),
        publicPublishedPosts: numeric(metrics?.publicPublishedPosts),
        totalPosts: numeric(metrics?.publicPublishedPosts),
        todayPublicPosts: numeric(metrics?.todayPublicPosts),
        todayPosts: numeric(metrics?.todayPublicPosts),
        publicComments: numeric(metrics?.publicComments),
        totalComments: numeric(metrics?.publicComments),
        todayPublicComments: numeric(metrics?.todayPublicComments),
        todayComments: numeric(metrics?.todayPublicComments),
        userCreatedCircles: numeric(metrics?.userCreatedCircles),
        totalCircles: numeric(metrics?.userCreatedCircles),
      },
      audience: {
        newUsers: numeric(metrics?.newUsers),
        dailyActiveUsers: numeric(metrics?.dailyActiveUsers),
        weeklyActiveUsers: numeric(metrics?.weeklyActiveUsers),
      },
      activity: {
        newPublicPosts: numeric(metrics?.newPublicPosts),
        newPosts: numeric(metrics?.newPublicPosts),
        newPublicComments: numeric(metrics?.newPublicComments),
        newComments: numeric(metrics?.newPublicComments),
        newConversations: numeric(metrics?.newConversations),
        activeUserCreatedCircles: numeric(metrics?.activeUserCreatedCircles),
        activeCircles: numeric(metrics?.activeUserCreatedCircles),
      },
      trust: {
        verificationApplications: numeric(metrics?.verificationApplications),
        pendingVerifications: numeric(metrics?.pendingVerifications),
        reportsCreated: numeric(metrics?.reportsCreated),
        openCases: numeric(metrics?.openCases),
        openAppeals: numeric(metrics?.openAppeals),
        activeRestrictions: numeric(metrics?.activeRestrictions),
        averageReportHandlingHours:
          metrics?.averageReportHandlingHours == null
            ? null
            : Number(numeric(metrics.averageReportHandlingHours).toFixed(1)),
      },
      growth: {
        badgesAwarded: numeric(metrics?.badgesAwarded),
        badgeUpgrades: numeric(metrics?.badgeUpgrades),
      },
      // W10 additive: daily engagement series + content type distribution.
      contentTrend,
      postTypeDistribution,
      // C2 additive: multi-series trends, retention cohorts, moderation SLA
      // percentiles and content structure (all Asia/Shanghai natural days).
      trends: analytics.trends,
      retention: analytics.retention,
      moderationSla: analytics.moderationSla,
      contentStructure: analytics.contentStructure,
    };
  });
}
