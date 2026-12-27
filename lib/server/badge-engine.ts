import {
  and,
  avg,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  sql,
  sum,
} from "drizzle-orm";

import {
  BADGE_DEFINITIONS,
  BADGE_DEFINITION_MAP,
  badgeLevelFor,
  nextBadgeTier,
  type BadgeDefinition,
} from "@/lib/badges";
import { campusDateKey, longestCampusStreak } from "@/lib/campus-time";
import {
  getDatabase,
  withDatabaseReadRetry,
  withDatabaseRetry,
  type DatabaseTransaction,
} from "@/lib/server/db/client";
import { isBadgeV2Enabled } from "@/lib/server/feature-flags";
import { getServerCircleCreationEligibility } from "@/lib/server/circle-governance";
import { reconcileGrowthContributionFactsInTransaction } from "@/lib/server/growth-contributions";
import {
  badgeDefinitions,
  badgeAuditLogs,
  badgeEvents,
  badgeLevelUnlocks,
  badgeShowcaseSlots,
  circleMembers,
  circles,
  commentLikes,
  comments,
  notifications,
  postLikes,
  posts,
  reviews,
  userBadges,
} from "@/lib/server/db/schema";

type Database = ReturnType<typeof getDatabase>;
type DatabaseExecutor = Pick<Database, "select" | "insert" | "update" | "delete">;

const METRIC_BY_BADGE: Record<string, string> = {
  "trusted-seller": "market_completed",
  "errand-helper": "errand_completed",
  "lost-guardian": "lost_completed",
  "skills-expert": "skills_completed",
  "buddy-reliable": "buddy_completed",
};

export async function syncBadgeDefinitions(db: DatabaseExecutor = getDatabase()) {
  if (!BADGE_DEFINITIONS.length) return;
  await db
    .insert(badgeDefinitions)
    .values(
      BADGE_DEFINITIONS.map((definition) => ({
        id: definition.id,
        name: definition.name,
        category: definition.category,
        kind: definition.kind,
        source: definition.source,
        group: definition.group,
        showcasePolicy: definition.showcasePolicy,
        actionKind: definition.actionKind,
        publicDescription: definition.publicDescription,
        grantMode: definition.grantMode,
        defaultValidityDays: definition.defaultValidityDays,
        description: definition.description,
        criteriaText: definition.criteriaText,
        unit: definition.unit,
        motif: definition.icon,
        tiers: definition.tiers,
        version: 2,
        active: true,
      })),
    )
    .onConflictDoUpdate({
      target: badgeDefinitions.id,
      set: {
        name: sql`excluded.name`,
        category: sql`excluded.category`,
        kind: sql`excluded.kind`,
        source: sql`excluded.source`,
        group: sql`excluded.group`,
        showcasePolicy: sql`excluded.showcase_policy`,
        actionKind: sql`excluded.action_kind`,
        publicDescription: sql`excluded.public_description`,
        grantMode: sql`excluded.grant_mode`,
        defaultValidityDays: sql`excluded.default_validity_days`,
        description: sql`excluded.description`,
        criteriaText: sql`excluded.criteria_text`,
        unit: sql`excluded.unit`,
        motif: sql`excluded.motif`,
        tiers: sql`excluded.tiers`,
        version: sql`excluded.version`,
        active: sql`excluded.active`,
      },
    });
  await db
    .update(badgeDefinitions)
    .set({ active: false })
    .where(eq(badgeDefinitions.id, "circle-extra-slot"));
}

export async function reconcileFunctionalBadges(userId: string) {
  const db = getDatabase();
  await syncBadgeDefinitions(db);
  const eligibility = await getServerCircleCreationEligibility(userId);
  const states = [
    {
      badgeId: "circle-create-access",
      active: Boolean(
        eligibility.accountReady &&
          eligibility.studentIdentityVerified &&
          eligibility.contributorQualified,
      ),
      progress:
        eligibility.accountReady &&
        eligibility.studentIdentityVerified &&
        eligibility.contributorQualified
          ? 1
          : 0,
    },
  ];
  const now = new Date();
  for (const state of states) {
    const [existingState] = await db
      .select({ status: userBadges.status, updatedAt: userBadges.updatedAt })
      .from(userBadges)
      .where(
        and(
          eq(userBadges.userId, userId),
          eq(userBadges.badgeId, state.badgeId),
        ),
      )
      .limit(1);
    await db
      .insert(userBadges)
      .values({
        userId,
        badgeId: state.badgeId,
        level: state.active ? 1 : 0,
        progress: state.progress,
        visible: true,
        status: state.active ? "active" : "revoked",
        primary: false,
        awardedAt: state.active ? now : null,
      })
      .onConflictDoUpdate({
        target: [userBadges.userId, userBadges.badgeId],
        set: {
          level: state.active ? 1 : 0,
          progress: state.progress,
          status: state.active ? "active" : "revoked",
          ...(state.active
            ? {
                awardedAt: sql`coalesce(${userBadges.awardedAt}, excluded.awarded_at)`,
              }
            : {}),
          updatedAt: now,
        },
      });
    const becameActive = state.active && existingState?.status !== "active";
    const becameRevoked = !state.active && existingState?.status === "active";
    if (becameActive || becameRevoked) {
      await db
        .insert(notifications)
        .values({
          recipientId: userId,
          category: "system",
          presentation: "important",
          eventKey: `circle-create-access:${becameActive ? "granted" : "revoked"}:${existingState?.updatedAt.toISOString() ?? now.toISOString()}`,
          entityType: "badge",
          entityId: state.badgeId,
          title: becameActive ? "已获得圈子发起资格" : "圈子发起资格暂时失效",
          body: becameActive
            ? "你已完成在校生认证、初次发声和友善互动，可以发起一个圈子。"
            : "当前有一项资格条件不再满足；已有圈子不会被删除或关闭，重新满足条件后资格会自动恢复。",
        })
        .onConflictDoNothing();
    }
    if (!state.active)
      await db
        .delete(badgeShowcaseSlots)
        .where(
          and(
            eq(badgeShowcaseSlots.userId, userId),
            eq(badgeShowcaseSlots.badgeId, state.badgeId),
          ),
        );
  }
  await db
    .update(userBadges)
    .set({
      status: "revoked",
      visible: false,
      primary: false,
      revokedReason: "额外圈子名额政策已下线；历史记录仅保留审计。",
      updatedAt: now,
    })
    .where(
      and(
        eq(userBadges.userId, userId),
        eq(userBadges.badgeId, "circle-extra-slot"),
      ),
    );
  await db
    .delete(badgeShowcaseSlots)
    .where(
      and(
        eq(badgeShowcaseSlots.userId, userId),
        eq(badgeShowcaseSlots.badgeId, "circle-extra-slot"),
      ),
    );
}

async function userMetrics(userId: string, db: Database) {
  const contributionMetrics = await reconcileGrowthContributionFactsInTransaction(userId, db as unknown as DatabaseTransaction);
  const [
    postRows,
    commentRows,
    [treeholeEcho],
    [circleContributions],
    [ownedCircles],
    [adminCircles],
    eventRows,
    ratingRows,
  ] = await withDatabaseReadRetry(async () => Promise.all([
    db
      .select({ id: posts.id, createdAt: posts.createdAt })
      .from(posts)
      .where(
        and(
          eq(posts.authorId, userId),
          eq(posts.auditStatus, "approved"),
          eq(posts.publicationState, "published"),
          isNull(posts.deletedAt),
        ),
      ),
    db
      .select({ body: comments.body, createdAt: comments.createdAt })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .where(
        and(
          eq(comments.authorId, userId),
          ne(posts.authorId, userId),
          eq(comments.auditStatus, "approved"),
          isNull(comments.deletedAt),
          eq(posts.auditStatus, "approved"),
          eq(posts.publicationState, "published"),
          isNull(posts.deletedAt),
        ),
      ),
    db
      .select({ value: sql<number>`count(distinct ${comments.id})` })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .innerJoin(commentLikes, eq(commentLikes.commentId, comments.id))
      .where(
        and(
          eq(comments.authorId, userId),
          eq(posts.type, "treehole"),
          eq(comments.auditStatus, "approved"),
          isNull(comments.deletedAt),
          ne(commentLikes.userId, userId),
        ),
      ),
    db
      .select({ value: sql<number>`count(distinct ${posts.id})` })
      .from(posts)
      .leftJoin(
        postLikes,
        and(eq(postLikes.postId, posts.id), ne(postLikes.userId, userId)),
      )
      .leftJoin(
        comments,
        and(
          eq(comments.postId, posts.id),
          ne(comments.authorId, userId),
          isNull(comments.deletedAt),
        ),
      )
      .where(
        and(
          eq(posts.authorId, userId),
          isNotNull(posts.circleId),
          eq(posts.auditStatus, "approved"),
          isNull(posts.deletedAt),
          sql`(${postLikes.userId} is not null or ${comments.id} is not null)`,
        ),
      ),
    db
      .select({ value: count() })
      .from(circles)
      .where(
        and(eq(circles.ownerId, userId), eq(circles.auditStatus, "approved")),
      ),
    db
      .select({ value: count() })
      .from(circleMembers)
      .where(
        and(eq(circleMembers.userId, userId), eq(circleMembers.role, "admin")),
      ),
    db
      .select({
        metricKey: badgeEvents.metricKey,
        value: sum(badgeEvents.delta),
      })
      .from(badgeEvents)
      .where(eq(badgeEvents.userId, userId))
      .groupBy(badgeEvents.metricKey),
    db
      .select({ entityType: reviews.entityType, value: avg(reviews.rating) })
      .from(reviews)
      .where(
        and(
          eq(reviews.revieweeId, userId),
          eq(reviews.auditStatus, "approved"),
        ),
      )
      .groupBy(reviews.entityType),
  ]));

  const meaningfulDates = [
    ...postRows.map((row) => row.createdAt),
    ...commentRows.map((row) => row.createdAt),
  ];
  const values = new Map<string, number>([
    ["first-post", contributionMetrics.firstVoiceCount],
    ["first-reply", commentRows.length],
    ["campus-recorder", postRows.length],
    [
      "campus-regular",
      new Set(meaningfulDates.map(campusDateKey).filter(Boolean)).size,
    ],
    ["seven-days", longestCampusStreak(meaningfulDates)],
    ["warm-commenter", contributionMetrics.friendlyInteractionCount],
    ["treehole-echo", Number(treeholeEcho?.value ?? 0)],
    ["circle-builder", Number(circleContributions?.value ?? 0)],
    ["circle-owner", Number(ownedCircles?.value ?? 0)],
    ["circle-admin", Number(adminCircles?.value ?? 0)],
    ["community-collaborator", 0],
  ]);
  for (const [badgeId, metricKey] of Object.entries(METRIC_BY_BADGE)) {
    values.set(
      badgeId,
      Number(eventRows.find((row) => row.metricKey === metricKey)?.value ?? 0),
    );
  }
  values.set(
    "first-help",
    ["market_completed", "errand_completed", "lost_completed"].reduce(
      (total, metricKey) =>
        total +
        Number(eventRows.find((row) => row.metricKey === metricKey)?.value ?? 0),
      0,
    ),
  );
  const ratings = new Map(
    ratingRows.map((row) => [row.entityType, Number(row.value ?? 0)]),
  );
  return { values, ratings };
}

async function evaluateBadgesForUserOnce(
  userId: string,
  options?: { allowDowngrade?: boolean; db?: Database; definitionsReady?: boolean },
) {
  const db = options?.db ?? getDatabase();
  if (!options?.definitionsReady) await syncBadgeDefinitions(db);
  if (!isBadgeV2Enabled()) return [];
  const { values, ratings } = await userMetrics(userId, db);
  const currentRows = await withDatabaseReadRetry(async () =>
    db
      .select()
      .from(userBadges)
      .where(eq(userBadges.userId, userId)),
  );
  const unlocked: Array<{ badgeId: string; level: number }> = [];

  await Promise.all(BADGE_DEFINITIONS.filter(
    (item) => item.kind !== "certification" && item.kind !== "functional",
  ).map(async (definition) => {
    const progress = values.get(definition.id) ?? 0;
    const rating =
      definition.source && ["errand", "skills"].includes(definition.source)
        ? (ratings.get(definition.source) ?? 0)
        : 5;
    const eligible = badgeLevelFor(definition, progress, rating);
    const existing = currentRows.find((row) => row.badgeId === definition.id);
    const level = options?.allowDowngrade
      ? eligible
      : Math.max(existing?.level ?? 0, eligible);
    // Persist partial progress before the first tier is reached. Without this,
    // valid contributions existed in the fact ledger but the dashboard stayed
    // at zero until the badge unlocked, which made 0 -> 1 -> 2 appear broken.
    if (!level && !existing && progress <= 0) return;
    const now = new Date();
    const revoked = Boolean(existing?.status === "active" && (existing.level ?? 0) > 0 && level === 0);
    const restored = Boolean(existing?.status === "revoked" && level > 0);

    await db
      .insert(userBadges)
      .values({
        userId,
        badgeId: definition.id,
        level,
        progress,
        visible: existing?.visible ?? true,
        status: level > 0 ? "active" : "revoked",
        awardedAt: existing?.awardedAt ?? (level > 0 ? now : null),
        revokedAt: level > 0 ? null : now,
        revokedReason: level > 0 ? "" : "当前有效贡献不足，达到条件后会自动恢复。",
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [userBadges.userId, userBadges.badgeId],
        set: {
          level,
          progress,
          status: level > 0 ? "active" : "revoked",
          revokedAt: level > 0 ? null : now,
          revokedReason: level > 0 ? "" : "当前有效贡献不足，达到条件后会自动恢复。",
          updatedAt: now,
        },
      });
    if (level === 0)
      await db
        .delete(badgeShowcaseSlots)
        .where(
          and(
            eq(badgeShowcaseSlots.userId, userId),
            eq(badgeShowcaseSlots.badgeId, definition.id),
          ),
        );
    if (options?.allowDowngrade) {
      await db
        .update(badgeLevelUnlocks)
        .set({ revokedAt: now })
        .where(
          and(
            eq(badgeLevelUnlocks.userId, userId),
            eq(badgeLevelUnlocks.badgeId, definition.id),
            gt(badgeLevelUnlocks.level, level),
            isNull(badgeLevelUnlocks.revokedAt),
          ),
        );
    }
    if (level > 0 && (options?.allowDowngrade || restored))
      await db
        .update(badgeLevelUnlocks)
        .set({ revokedAt: null })
        .where(
          and(
            eq(badgeLevelUnlocks.userId, userId),
            eq(badgeLevelUnlocks.badgeId, definition.id),
            lte(badgeLevelUnlocks.level, level),
          ),
        );

    if (revoked || restored) {
      await db
        .insert(notifications)
        .values({
          recipientId: userId,
          category: "system",
          eventKey: `badge-state:${definition.id}:${revoked ? "revoked" : "restored"}:${existing?.updatedAt.toISOString() ?? now.toISOString()}`,
          entityType: "badge",
          entityId: definition.id,
          title: revoked ? `「${definition.name}」暂时失效` : `「${definition.name}」已恢复`,
          body: revoked
            ? "对应的有效内容或互动已不再满足规则；重新完成条件后会自动恢复，不影响历史记录。"
            : "新的有效贡献已满足条件，徽章和相关资格已自动恢复。",
        })
        .onConflictDoNothing();
      if (restored) unlocked.push({ badgeId: definition.id, level });
    }

    const newlyUnlockedTiers = [];
    for (const tier of definition.tiers.filter((item) => item.level <= level)) {
      const [created] = await db
        .insert(badgeLevelUnlocks)
        .values({ userId, badgeId: definition.id, level: tier.level })
        .onConflictDoNothing()
        .returning();
      if (!created) continue;
      unlocked.push({ badgeId: definition.id, level: tier.level });
      newlyUnlockedTiers.push(tier);
    }
    const highestNewTier = newlyUnlockedTiers.at(-1);
    if (highestNewTier)
      await db
        .insert(notifications)
        .values({
          recipientId: userId,
          category: "system",
          eventKey: `badge:${definition.id}:level:${highestNewTier.level}`,
          entityType: "badge",
          entityId: definition.id,
          title: `${definition.name}升级至 Lv.${highestNewTier.level}`,
          body:
            newlyUnlockedTiers.length > 1
              ? `已连续解锁至「${highestNewTier.label}」阶段`
              : `${highestNewTier.label}阶段已解锁`,
        })
        .onConflictDoNothing();
  }));
  return unlocked;
}

export function evaluateBadgesForUser(
  userId: string,
  options?: { allowDowngrade?: boolean; db?: Database },
) {
  return withDatabaseRetry(
    async () => {
      const db = options?.db ?? getDatabase();
      // Keep the shared definition upsert outside the per-user transaction so
      // unrelated accounts do not hold its rows for the entire evaluation.
      await syncBadgeDefinitions(db);
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('badge-reconcile'), hashtext(${userId}))`);
        return evaluateBadgesForUserOnce(userId, {
          ...options,
          db: tx as unknown as Database,
          definitionsReady: true,
        });
      });
    },
    3,
  );
}

export async function recordBadgeEvent(input: {
  userId: string;
  eventKey: string;
  metricKey: string;
  entityType?: string;
  entityId?: string;
  delta?: number;
  metadata?: Record<string, string | number | boolean | null>;
}) {
  const db = getDatabase();
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const [created] = await db
        .insert(badgeEvents)
        .values({ ...input, delta: input.delta ?? 1 })
        .onConflictDoNothing()
        .returning();

      // Reconcile even when the idempotent event already exists. This covers a
      // committed insert whose network response was lost before badge evaluation.
      await evaluateBadgesForUser(input.userId, { db });
      return Boolean(created);
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 80 * (attempt + 1)));
    }
  }

  throw lastError;
}

export async function grantCertification(input: {
  userId: string;
  badgeIds: string[];
  eventKey: string;
  db?: DatabaseExecutor;
  notify?: boolean;
  sourceType?: string;
  sourceId?: string;
  actorId?: string;
  expiresAt?: Date | null;
}) {
  const db = input.db ?? getDatabase();
  await syncBadgeDefinitions(db);
  for (const badgeId of input.badgeIds) {
    const definition = BADGE_DEFINITION_MAP.get(badgeId);
    if (!definition || definition.kind !== "certification") continue;
    const [existing] = await db
      .select()
      .from(userBadges)
      .where(
        and(
          eq(userBadges.userId, input.userId),
          eq(userBadges.badgeId, badgeId),
        ),
      )
      .limit(1);
    await db
      .insert(userBadges)
      .values({
        userId: input.userId,
        badgeId,
        level: 1,
        progress: 1,
        visible: true,
        status: "active",
        sourceType: input.sourceType ?? "identity",
        sourceId: input.sourceId ?? input.eventKey,
        grantedBy: input.actorId,
        awardedAt: existing?.awardedAt ?? new Date(),
        expiresAt: input.expiresAt ?? null,
        revokedAt: null,
        revokedReason: "",
      })
      .onConflictDoUpdate({
        target: [userBadges.userId, userBadges.badgeId],
        set: {
          level: 1,
          progress: 1,
          status: "active",
          sourceType: input.sourceType ?? "identity",
          sourceId: input.sourceId ?? input.eventKey,
          grantedBy: input.actorId,
          expiresAt: input.expiresAt ?? null,
          revokedAt: null,
          revokedReason: "",
          updatedAt: new Date(),
        },
      });
    await db.insert(badgeAuditLogs).values({
      userId: input.userId,
      badgeId,
      actorId: input.actorId,
      action: existing?.status === "active" ? "reconciled" : "granted",
      sourceType: input.sourceType ?? "identity",
      sourceId: input.sourceId ?? input.eventKey,
      reason: "认证事实同步",
    });
    await db
      .insert(badgeLevelUnlocks)
      .values({ userId: input.userId, badgeId, level: 1 })
      .onConflictDoNothing();
    if (input.notify !== false)
      await db
        .insert(notifications)
        .values({
          recipientId: input.userId,
          category: "system",
          eventKey: `${input.eventKey}:${badgeId}`,
          entityType: "badge",
          entityId: badgeId,
          presentation: "important",
          title: `认证通过：${definition.name}`,
          body: "该认证由校园同学圈人工审核，不代表学校官方认证。",
        })
        .onConflictDoNothing();
  }
}

export async function revokeCertification(
  userId: string,
  badgeIds: string[],
  db: DatabaseExecutor = getDatabase(),
  options?: { actorId?: string; reason?: string; sourceId?: string },
) {
  if (!badgeIds.length) return;
  const now = new Date();
  await db
    .update(userBadges)
    .set({
      status: "revoked",
      visible: false,
      revokedAt: now,
      revokedReason: options?.reason ?? "对应认证已失效",
      updatedAt: now,
    })
    .where(
      and(eq(userBadges.userId, userId), inArray(userBadges.badgeId, badgeIds)),
    );
  await db
    .delete(badgeShowcaseSlots)
    .where(
      and(
        eq(badgeShowcaseSlots.userId, userId),
        inArray(badgeShowcaseSlots.badgeId, badgeIds),
      ),
    );
  await db.insert(badgeAuditLogs).values(
    badgeIds.map((badgeId) => ({
      userId,
      badgeId,
      actorId: options?.actorId,
      action: "revoked",
      sourceType: "identity",
      sourceId: options?.sourceId,
      reason: options?.reason ?? "对应认证已失效",
    })),
  );
  await db
    .update(badgeLevelUnlocks)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(badgeLevelUnlocks.userId, userId),
        inArray(badgeLevelUnlocks.badgeId, badgeIds),
        isNull(badgeLevelUnlocks.revokedAt),
      ),
    );
}

export async function grantManagedBadge(input: {
  userId: string;
  badgeId: string;
  actorStaffId: string;
  reason: string;
  sourceId?: string;
  expiresAt?: Date | null;
}) {
  const db = getDatabase();
  await syncBadgeDefinitions(db);
  const definition = BADGE_DEFINITION_MAP.get(input.badgeId);
  if (!definition || definition.grantMode !== "manual") {
    // Allow admin-created manual definitions that only exist in the database.
    const [dbDefinition] = await db
      .select({ grantMode: badgeDefinitions.grantMode, active: badgeDefinitions.active })
      .from(badgeDefinitions)
      .where(eq(badgeDefinitions.id, input.badgeId))
      .limit(1);
    if (
      !dbDefinition ||
      dbDefinition.grantMode !== "manual" ||
      dbDefinition.active !== true
    ) {
      throw new Error("badge_not_manually_grantable");
    }
  }
  const now = new Date();
  const [existing] = await db
    .select()
    .from(userBadges)
    .where(
      and(
        eq(userBadges.userId, input.userId),
        eq(userBadges.badgeId, input.badgeId),
      ),
    )
    .limit(1);
  await db.transaction(async (tx) => {
    await tx
      .insert(userBadges)
      .values({
        userId: input.userId,
        badgeId: input.badgeId,
        level: 1,
        progress: 1,
        visible: true,
        status: "active",
        sourceType: "manual",
        sourceId: input.sourceId,
        grantedBy: null,
        grantedByStaffId: input.actorStaffId,
        awardedAt: existing?.awardedAt ?? now,
        expiresAt: input.expiresAt ?? null,
        revokedAt: null,
        revokedReason: "",
      })
      .onConflictDoUpdate({
        target: [userBadges.userId, userBadges.badgeId],
        set: {
          level: 1,
          progress: 1,
          visible: true,
          status: "active",
          sourceType: "manual",
          sourceId: input.sourceId,
          grantedBy: null,
          grantedByStaffId: input.actorStaffId,
          expiresAt: input.expiresAt ?? null,
          revokedAt: null,
          revokedReason: "",
          updatedAt: now,
        },
      });
    await tx
      .insert(badgeLevelUnlocks)
      .values({ userId: input.userId, badgeId: input.badgeId, level: 1 })
      .onConflictDoNothing();
    await tx.insert(badgeAuditLogs).values({
      userId: input.userId,
      badgeId: input.badgeId,
      actorStaffId: input.actorStaffId,
      action: "granted",
      sourceType: "manual",
      sourceId: input.sourceId,
      reason: input.reason,
    });
  });
}

export async function revokeManagedBadge(input: {
  userId: string;
  badgeId: string;
  actorStaffId: string;
  reason: string;
}) {
  const db = getDatabase();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(userBadges)
      .set({
        status: "revoked",
        visible: false,
        revokedAt: now,
        revokedReason: input.reason,
        updatedAt: now,
      })
      .where(
        and(
          eq(userBadges.userId, input.userId),
          eq(userBadges.badgeId, input.badgeId),
        ),
      );
    await tx
      .delete(badgeShowcaseSlots)
      .where(
        and(
          eq(badgeShowcaseSlots.userId, input.userId),
          eq(badgeShowcaseSlots.badgeId, input.badgeId),
        ),
      );
    await tx.insert(badgeAuditLogs).values({
      userId: input.userId,
      badgeId: input.badgeId,
      actorStaffId: input.actorStaffId,
      action: "revoked",
      sourceType: "manual",
      reason: input.reason,
    });
  });
}

async function expireBadgesForUsers(userIds: string[]) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  const db = getDatabase();
  const now = new Date();
  const expiring = await db
    .select({ userId: userBadges.userId, badgeId: userBadges.badgeId })
    .from(userBadges)
    .where(
      and(
        inArray(userBadges.userId, ids),
        eq(userBadges.status, "active"),
        isNotNull(userBadges.expiresAt),
        lte(userBadges.expiresAt, now),
      ),
    );
  if (!expiring.length) return;
  await db.transaction(async (tx) => {
    await tx
      .update(userBadges)
      .set({ status: "expired", visible: false, updatedAt: now })
      .where(
        and(
          inArray(userBadges.userId, ids),
          eq(userBadges.status, "active"),
          isNotNull(userBadges.expiresAt),
          lte(userBadges.expiresAt, now),
        ),
      );
    for (const item of expiring)
      await tx
        .delete(badgeShowcaseSlots)
        .where(
          and(
            eq(badgeShowcaseSlots.userId, item.userId),
            eq(badgeShowcaseSlots.badgeId, item.badgeId),
          ),
        );
    await tx.insert(badgeAuditLogs).values(
      expiring.map((item) => ({
        userId: item.userId,
        badgeId: item.badgeId,
        action: "expired",
        sourceType: "system",
        reason: "徽章有效期已结束",
      })),
    );
  });
}

function expireBadgesForUser(userId: string) {
  return expireBadgesForUsers([userId]);
}

export async function readBadgeDashboard(userId: string) {
  const db = getDatabase();
  await Promise.all([
    reconcileFunctionalBadges(userId),
    expireBadgesForUser(userId),
  ]);
  const [records, slots, unlocks, pendingPostRows, pendingCommentRows] = await withDatabaseReadRetry(async () => Promise.all([
    db.select().from(userBadges).where(eq(userBadges.userId, userId)),
    db
      .select()
      .from(badgeShowcaseSlots)
      .where(eq(badgeShowcaseSlots.userId, userId))
      .orderBy(badgeShowcaseSlots.slot),
    db
      .select()
      .from(badgeLevelUnlocks)
      .where(eq(badgeLevelUnlocks.userId, userId))
      .orderBy(desc(badgeLevelUnlocks.unlockedAt)),
    db
      .select({ value: count() })
      .from(posts)
      .where(and(
        eq(posts.authorId, userId),
        eq(posts.auditStatus, "pending"),
        eq(posts.publicationState, "published"),
        isNull(posts.deletedAt),
      )),
    db
      .select({ value: count() })
      .from(comments)
      .where(and(
        eq(comments.authorId, userId),
        eq(comments.auditStatus, "pending"),
        isNull(comments.deletedAt),
      )),
  ]));
  const pendingPostCount = Number(pendingPostRows[0]?.value ?? 0);
  const pendingCommentCount = Number(pendingCommentRows[0]?.value ?? 0);
  const items = BADGE_DEFINITIONS.map((definition) => {
    const record = records.find((item) => item.badgeId === definition.id);
    const level = Math.min(5, Math.max(0, record?.level ?? 0)) as
      | 0
      | 1
      | 2
      | 3
      | 4
      | 5;
    const progress = record?.progress ?? 0;
    const currentTier =
      definition.tiers.find((tier) => tier.level === level) ?? null;
    const nextTier = nextBadgeTier(definition, level);
    const start = currentTier?.threshold ?? 0;
    const percent = nextTier
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((progress - start) / Math.max(1, nextTier.threshold - start)) *
                100,
            ),
          ),
        )
      : level
        ? 100
        : 0;
    return {
      definition,
      progress,
      pendingProgress:
        definition.progressMode !== "PENDING_CONFIRMATION"
          ? 0
          : definition.actionKind === "publish"
          ? pendingPostCount
          : definition.actionKind === "comment"
            ? pendingCommentCount
            : 0,
      level,
      earned: level > 0 && record?.status === "active",
      lifecycle:
        record?.status === "revoked"
          ? "revoked"
          : record?.status === "expired"
            ? "expired"
            : record?.status === "active" && record.expiresAt &&
                record.expiresAt.getTime() - Date.now() <= 30 * 24 * 60 * 60 * 1000
              ? "expiring"
              : record?.status === "active"
                ? "active"
                : progress > 0
                  ? "progress"
                  : "locked",
      expiresAt: record?.expiresAt ?? null,
      revokedReason: record?.revokedReason ?? "",
      visible: record?.visible ?? true,
      nextTier,
      percent,
      slot: slots.find((slot) => slot.badgeId === definition.id)?.slot ?? null,
      unlockedAt: unlocks
        .filter((item) => item.badgeId === definition.id && !item.revokedAt)
        .map((item) => ({ level: item.level, at: item.unlockedAt })),
    };
  });
  return { items, showcase: slots };
}

export async function getPublicBadgeSummary(userIds: string[]) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return new Map<string, null>();
  await expireBadgesForUsers(ids);
  const rows = await withDatabaseReadRetry(async () =>
    getDatabase()
      .select({
        userId: badgeShowcaseSlots.userId,
        slot: badgeShowcaseSlots.slot,
        badge: badgeDefinitions,
        record: userBadges,
      })
      .from(badgeShowcaseSlots)
      .innerJoin(
        userBadges,
        and(
          eq(userBadges.userId, badgeShowcaseSlots.userId),
          eq(userBadges.badgeId, badgeShowcaseSlots.badgeId),
        ),
      )
      .innerJoin(
        badgeDefinitions,
        eq(badgeDefinitions.id, badgeShowcaseSlots.badgeId),
      )
      .where(
        and(
          inArray(badgeShowcaseSlots.userId, ids),
          eq(badgeShowcaseSlots.slot, 1),
          eq(userBadges.visible, true),
          eq(userBadges.status, "active"),
          eq(badgeDefinitions.active, true),
          ne(badgeDefinitions.kind, "certification"),
          ne(badgeDefinitions.kind, "role"),
        ),
      ),
  );
  return new Map(
    ids.map((id) => {
      const row = rows.find((item) => item.userId === id);
      return [
        id,
        row
          ? {
              id: row.badge.id,
              name: row.badge.name,
              category: row.badge.category,
              kind: row.badge.kind,
              motif: row.badge.motif,
              level: row.record.level,
            }
          : null,
      ] as const;
    }),
  );
}

export async function getPublicBadgeShowcase(userId: string) {
  await expireBadgesForUser(userId);
  return getDatabase()
    .select({
      slot: badgeShowcaseSlots.slot,
      badge: badgeDefinitions,
      record: userBadges,
    })
    .from(badgeShowcaseSlots)
    .innerJoin(
      userBadges,
      and(
        eq(userBadges.userId, badgeShowcaseSlots.userId),
        eq(userBadges.badgeId, badgeShowcaseSlots.badgeId),
      ),
    )
    .innerJoin(
      badgeDefinitions,
      eq(badgeDefinitions.id, badgeShowcaseSlots.badgeId),
    )
    .where(
      and(
        eq(badgeShowcaseSlots.userId, userId),
        eq(userBadges.visible, true),
        eq(userBadges.status, "active"),
        eq(badgeDefinitions.active, true),
        ne(badgeDefinitions.kind, "certification"),
        ne(badgeDefinitions.kind, "role"),
      ),
    )
    .orderBy(badgeShowcaseSlots.slot)
    .limit(3);
}

/**
 * Active, manually-granted badges for one public profile. Unlike the curated
 * showcase (which only contains badges the user placed into slots), these
 * surface automatically right after a staff grant, and a revoked / expired /
 * hidden badge disappears without the user editing their showcase. Single
 * query; the view layer de-duplicates against curated showcase badges.
 */
export async function getPublicStaffBadges(
  userId: string,
  limit = 6,
): Promise<
  Array<{
    id: string;
    name: string;
    kind: string;
    category: string;
    motif: string;
    level: number;
  }>
> {
  await expireBadgesForUser(userId);
  return getDatabase()
    .select({
      id: badgeDefinitions.id,
      name: badgeDefinitions.name,
      kind: badgeDefinitions.kind,
      category: badgeDefinitions.category,
      motif: badgeDefinitions.motif,
      level: userBadges.level,
    })
    .from(userBadges)
    .innerJoin(
      badgeDefinitions,
      eq(badgeDefinitions.id, userBadges.badgeId),
    )
    .where(
      and(
        eq(userBadges.userId, userId),
        eq(userBadges.status, "active"),
        eq(userBadges.visible, true),
        eq(badgeDefinitions.active, true),
        eq(badgeDefinitions.grantMode, "manual"),
        ne(badgeDefinitions.kind, "certification"),
        ne(badgeDefinitions.kind, "role"),
      ),
    )
    .limit(limit);
}
