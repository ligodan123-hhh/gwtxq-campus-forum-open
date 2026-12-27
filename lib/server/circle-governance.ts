import { and, eq, gte, lt, inArray, isNull, sql, sum } from "drizzle-orm";

import {
  CIRCLE_CREATION_RULES,
  type CircleCreationEligibility,
  type CircleContributionType,
} from "@/lib/circle-governance";
import {
  buildCircleCreationBadgeProgress,
} from "@/lib/badge-rules";
import {
  getDatabase,
  withDatabaseReadRetry,
  type DatabaseTransaction,
} from "@/lib/server/db/client";
import {
  circleContributionEvents,
  circles,
  comments,
  growthEvents,
  posts,
  users,
} from "@/lib/server/db/schema";
import { reconcileGrowthForUser } from "@/lib/server/growth";
import { hasActiveStudentIdentity } from "@/lib/server/identity";
import { hasActiveOfficialDesignation } from "@/lib/server/official-accounts";
import { campusDateKey, campusDayRange } from "@/lib/campus-time";
import { reconcileGrowthContributionFacts } from "@/lib/server/growth-contributions";

export async function getServerCircleCreationEligibility(userId: string): Promise<CircleCreationEligibility> {
  const db = getDatabase();
  const contributionFacts = await reconcileGrowthContributionFacts(userId, db);
  const [userRows, events, owned, studentIdentityVerified] = await withDatabaseReadRetry(async () => Promise.all([
    db.select({ emailVerified: users.emailVerified, campusAccessStatus: users.campusAccessStatus })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    db.select({
      points: circleContributionEvents.points,
      occurredAt: circleContributionEvents.occurredAt,
    }).from(circleContributionEvents).where(and(
      eq(circleContributionEvents.userId, userId),
      isNull(circleContributionEvents.revokedAt),
    )),
    db.select({ id: circles.id }).from(circles).where(and(
      eq(circles.ownerId, userId),
      eq(circles.lifecycleStatus, "active"),
      inArray(circles.auditStatus, ["pending", "approved"]),
    )),
    hasActiveStudentIdentity(userId),
  ]));
  const [user] = userRows;
  const validContributionCount = events.length;
  const contributionDayCount = new Set(
    events.map((item) => campusDateKey(item.occurredAt)).filter(Boolean),
  ).size;
  const contributionScore = events.reduce((sum, item) => sum + item.points, 0);
  const accountReady = user?.emailVerified ?? false;
  const badgeRequirements = buildCircleCreationBadgeProgress({
    publishedPostCount: contributionFacts.firstVoiceCount,
    qualifiedCommentCount: contributionFacts.friendlyInteractionCount,
  });
  const earnedRequiredBadgeCount = badgeRequirements.filter(
    (requirement) => requirement.earned,
  ).length;
  const requiredBadgeCount = badgeRequirements.length;
  const baseQuota = CIRCLE_CREATION_RULES.maxOwned;
  const bonusQuota = 0;
  const totalQuota = baseQuota + bonusQuota;
  const activeOwnedCount = owned.length;
  const remainingSlots = Math.max(0, totalQuota - activeOwnedCount);
  const campusIdentityVerified =
    studentIdentityVerified ||
    (await hasActiveOfficialDesignation(userId));
  // Platform official accounts publish the community guidelines themselves, so
  // the "first post / friendly interaction" badges would be circular for them.
  const isPlatformOfficial = !studentIdentityVerified && campusIdentityVerified;
  const contributorQualified =
    earnedRequiredBadgeCount === requiredBadgeCount || isPlatformOfficial;
  const qualified = campusIdentityVerified && contributorQualified;
  const canCreate = qualified && remainingSlots > 0;
  const reason = !campusIdentityVerified
      ? "创建圈子需要完成有效的在校生身份认证。"
      : !contributorQualified
        ? `还需获得：${badgeRequirements.filter((item) => !item.earned).map((item) => `「${item.name}」`).join("、")}。`
      : remainingSlots <= 0
        ? "每位用户最多创建 1 个圈子，当前名额已使用。"
        : "已具备圈子发起资格。";

  return {
    canCreate,
    accountReady,
    studentIdentityVerified,
    campusIdentityVerified,
    contributorQualified,
    badgeRequirements,
    earnedRequiredBadgeCount,
    requiredBadgeCount,
    validContributionCount,
    contributionDayCount,
    contributionScore,
    requiredContributionCount: 0,
    requiredContributionDays: 0,
    requiredContributionScore: 0,
    baseQuota,
    bonusQuota,
    totalQuota,
    activeOwnedCount,
    remainingSlots,
    reason,
  };
}

const typePoints: Record<CircleContributionType, number> = {
  check_in: 1,
  approved_post: 3,
  valid_comment: 1,
};

const typeLimits: Partial<Record<CircleContributionType, number>> = {
  check_in: 1,
  approved_post: 2,
  valid_comment: 3,
};

type ContributionInput = {
  eventKey: string;
  circleId: string;
  userId: string;
  type: CircleContributionType;
  entityType?: string;
  entityId?: string;
};

/** Persist a contribution and its growth fact together on the caller's transaction. */
export async function recordServerCircleContributionFact(tx: DatabaseTransaction, input: ContributionInput) {
  if (input.entityType === "comment") {
    if (!input.entityId) throw new Error("Comment contribution requires its source");
    // Every caller must take the parent lock before the comment lock.  The
    // preliminary lookup is rechecked under those locks below.
    const [source] = await tx.select({ postId: comments.postId }).from(comments)
      .where(eq(comments.id, input.entityId)).limit(1);
    if (!source) return false;
    const [post] = await tx.select({ id: posts.id, deletedAt: posts.deletedAt,
      auditStatus: posts.auditStatus, visibility: posts.moderationVisibility,
      publicationState: posts.publicationState })
      .from(posts).where(eq(posts.id, source.postId)).for("share").limit(1);
    if (!post || post.deletedAt || post.auditStatus !== "approved" ||
        post.visibility !== "public" || post.publicationState !== "published") return false;
    const [comment] = await tx.select({ authorId: comments.authorId, deletedAt: comments.deletedAt,
      auditStatus: comments.auditStatus, visibility: comments.moderationVisibility })
      .from(comments).where(and(eq(comments.id, input.entityId), eq(comments.postId, post.id))).for("update").limit(1);
    if (!comment || comment.authorId !== input.userId || comment.deletedAt ||
        comment.auditStatus !== "approved" || comment.visibility !== "public") return false;
  } else if (input.entityType === "post") {
    if (!input.entityId) throw new Error("Post contribution requires its source");
    const [post] = await tx.select({ authorId: posts.authorId, deletedAt: posts.deletedAt,
      auditStatus: posts.auditStatus, visibility: posts.moderationVisibility,
      publicationState: posts.publicationState })
      .from(posts).where(eq(posts.id, input.entityId)).for("share").limit(1);
    if (!post || post.authorId !== input.userId || post.deletedAt || post.auditStatus !== "approved" ||
        post.visibility !== "public" || post.publicationState !== "published") return false;
  }
  // Serialize the daily contribution and growth limits for this account.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`circle-contribution:${input.userId}`}))`);
  const [existing] = await tx.select()
    .from(circleContributionEvents)
    .where(eq(circleContributionEvents.eventKey, input.eventKey))
    .for("update")
    .limit(1);
  if (existing && (existing.userId !== input.userId || existing.circleId !== input.circleId ||
      existing.type !== input.type || existing.entityType !== (input.entityType ?? null) ||
      existing.entityId !== (input.entityId ?? null))) throw new Error("Conflicting contribution event");
  if (existing?.revokedAt) return false;
  let event = existing;
  if (!event) {
    const { start, end } = campusDayRange();
    const today = await tx.select({ type: circleContributionEvents.type, points: circleContributionEvents.points })
      .from(circleContributionEvents).where(and(eq(circleContributionEvents.userId, input.userId),
        gte(circleContributionEvents.occurredAt, start), lt(circleContributionEvents.occurredAt, end),
        isNull(circleContributionEvents.revokedAt)));
    const limit = typeLimits[input.type];
    if (limit && today.filter(item => item.type === input.type).length >= limit) return false;
    const used = today.reduce((total, item) => total + item.points, 0);
    const points = Math.min(typePoints[input.type], Math.max(0, 10 - used));
    if (points <= 0) return false;
    [event] = await tx.insert(circleContributionEvents).values({ ...input, points }).returning();
    if (!event) throw new Error("Contribution insert returned no row");
  }
  const growthKey = `growth:circle-contribution:${event.id}`;
  const [already] = await tx.select({ id: growthEvents.id }).from(growthEvents).where(eq(growthEvents.eventKey, growthKey)).limit(1);
  if (!already) {
    const { start, end } = campusDayRange(event.occurredAt);
    const [total] = await tx.select({ value: sum(growthEvents.points) }).from(growthEvents).where(and(
      eq(growthEvents.userId, input.userId), eq(growthEvents.type, "circle_contribution"),
      isNull(growthEvents.revokedAt), gte(growthEvents.occurredAt, start), lt(growthEvents.occurredAt, end),
    ));
    const points = Math.min(event.points, Math.max(0, 10 - Number(total?.value ?? 0)));
    if (points > 0) await tx.insert(growthEvents).values({
      userId: input.userId, eventKey: growthKey, type: "circle_contribution", points,
      description: "完成一次有效圈子贡献", sourceType: "circle_contribution", sourceId: event.id,
      occurredAt: event.occurredAt, metadata: { circleId: input.circleId, contributionType: input.type },
    }).onConflictDoNothing();
  }
  return !existing;
}

export async function recordServerCircleContribution(input: ContributionInput) {
  const result = await getDatabase().transaction(tx => recordServerCircleContributionFact(tx, input));
  await reconcileGrowthForUser(input.userId);
  return result;
}

/** Stored with the moderation action so older, unrelated revocations stay revoked. */
export type ModeratedContributionRevocation = {
  id: string;
  revokedAt: string;
  growthIds: string[];
  actionId: string;
};

async function lockContributionUsers(tx: DatabaseTransaction, userIds: string[]) {
  for (const userId of [...new Set(userIds)].sort())
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`circle-contribution:${userId}`}))`);
}

/** The caller locks the post, then all affected comments, before this helper. */
export async function revokeModeratedCircleContributions(
  tx: DatabaseTransaction,
  input: { postId?: string; commentIds: string[]; actionId: string },
) {
  const candidates: Array<{ id: string; userId: string }> = [];
  if (input.postId) candidates.push(...await tx.select({ id: circleContributionEvents.id, userId: circleContributionEvents.userId })
    .from(circleContributionEvents).where(and(eq(circleContributionEvents.entityType, "post"),
      eq(circleContributionEvents.entityId, input.postId), isNull(circleContributionEvents.revokedAt))));
  for (let offset = 0; offset < input.commentIds.length; offset += 500) {
    candidates.push(...await tx.select({ id: circleContributionEvents.id, userId: circleContributionEvents.userId })
      .from(circleContributionEvents).where(and(eq(circleContributionEvents.entityType, "comment"),
        inArray(circleContributionEvents.entityId, input.commentIds.slice(offset, offset + 500)), isNull(circleContributionEvents.revokedAt))));
  }
  if (!candidates.length) return { revocations: [] as ModeratedContributionRevocation[], userIds: [] as string[] };
  await lockContributionUsers(tx, candidates.map((item) => item.userId));
  // A sub-millisecond marker cannot be confused with the millisecond Date
  // written by the existing author-delete handlers. Preserve the exact text.
  const markerRows = await tx.execute(sql`select (date_trunc('milliseconds', clock_timestamp()) + interval '1 microsecond')::text as marker`);
  const marker = (markerRows as unknown as Array<{ marker: string }>)[0]?.marker;
  if (!marker) throw new Error("Could not create moderation revocation marker");
  const revoked: Array<{ id: string; userId: string }> = [];
  for (let offset = 0; offset < candidates.length; offset += 500) {
    revoked.push(...await tx.update(circleContributionEvents).set({ revokedAt: sql`${marker}::timestamptz` })
      .where(and(inArray(circleContributionEvents.id, candidates.slice(offset, offset + 500).map((item) => item.id)), isNull(circleContributionEvents.revokedAt)))
      .returning({ id: circleContributionEvents.id, userId: circleContributionEvents.userId }));
  }
  if (!revoked.length) return { revocations: [] as ModeratedContributionRevocation[], userIds: [] as string[] };
  const growth: Array<{ id: string; sourceId: string | null }> = [];
  const growthMarker = `moderation-revocation:${input.actionId}`;
  for (let offset = 0; offset < revoked.length; offset += 500) {
    growth.push(...await tx.update(growthEvents).set({
      revokedAt: sql`${marker}::timestamptz`, revokedReason: "关联内容因治理暂不可用",
      metadata: sql`${growthEvents.metadata} || jsonb_build_object(${growthMarker}::text, true)`,
    })
      .where(and(eq(growthEvents.sourceType, "circle_contribution"), inArray(growthEvents.sourceId, revoked.slice(offset, offset + 500).map((item) => item.id)), isNull(growthEvents.revokedAt)))
      .returning({ id: growthEvents.id, sourceId: growthEvents.sourceId }));
  }
  const growthBySource = new Map<string, string[]>();
  for (const row of growth) {
    if (!row.sourceId) continue;
    const ids = growthBySource.get(row.sourceId) ?? [];
    ids.push(row.id);
    growthBySource.set(row.sourceId, ids);
  }
  return {
    revocations: revoked.map((event) => ({
      id: event.id, revokedAt: marker, actionId: input.actionId,
      growthIds: growthBySource.get(event.id) ?? [],
    })),
    userIds: revoked.map((item) => item.userId),
  };
}

/** Restore only facts which this code can prove were revoked by moderation. */
export async function restoreModeratedCircleContributions(
  tx: DatabaseTransaction,
  records: ModeratedContributionRevocation[],
) {
  if (!records.length) return [] as string[];
  const ids = [...new Set(records.map((item) => item.id))];
  const candidates: Array<typeof circleContributionEvents.$inferSelect> = [];
  for (let offset = 0; offset < ids.length; offset += 500) {
    candidates.push(...await tx.select().from(circleContributionEvents)
      .where(inArray(circleContributionEvents.id, ids.slice(offset, offset + 500))));
  }
  await lockContributionUsers(tx, candidates.map((item) => item.userId));
  const restoredUsers = new Set<string>();
  const markersByEvent = new Map<string, ModeratedContributionRevocation[]>();
  for (const record of records) {
    const markers = markersByEvent.get(record.id) ?? [];
    markers.push(record);
    markersByEvent.set(record.id, markers);
  }
  // Older eligible events have priority if later contributions filled a limit.
  candidates.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id));
  for (const event of candidates) {
    const markers = markersByEvent.get(event.id) ?? [];
    for (const marker of markers) {
      const [current] = await tx.select().from(circleContributionEvents).where(and(
        eq(circleContributionEvents.id, event.id), sql`${circleContributionEvents.revokedAt} = ${marker.revokedAt}::timestamptz`,
      )).for("update").limit(1);
      if (!current) continue;
      const { start, end } = campusDayRange(current.occurredAt);
      const today = await tx.select({ type: circleContributionEvents.type, points: circleContributionEvents.points })
        .from(circleContributionEvents).where(and(eq(circleContributionEvents.userId, current.userId),
          gte(circleContributionEvents.occurredAt, start), lt(circleContributionEvents.occurredAt, end),
          isNull(circleContributionEvents.revokedAt)));
      const limit = typeLimits[current.type];
      if ((limit && today.filter((row) => row.type === current.type).length >= limit) ||
          today.reduce((total, row) => total + row.points, 0) + current.points > 10) break;
      await tx.update(circleContributionEvents).set({ revokedAt: null }).where(eq(circleContributionEvents.id, current.id));
      if (marker.growthIds.length) {
        const growthMarker = `moderation-revocation:${marker.actionId}`;
        const [total] = await tx.select({ value: sum(growthEvents.points) }).from(growthEvents).where(and(
          eq(growthEvents.userId, current.userId), eq(growthEvents.type, "circle_contribution"),
          isNull(growthEvents.revokedAt), gte(growthEvents.occurredAt, start), lt(growthEvents.occurredAt, end),
        ));
        const growth = await tx.select().from(growthEvents).where(and(
          inArray(growthEvents.id, marker.growthIds), eq(growthEvents.sourceType, "circle_contribution"),
          eq(growthEvents.sourceId, current.id), eq(growthEvents.revokedReason, "关联内容因治理暂不可用"),
          sql`${growthEvents.metadata} ->> ${growthMarker} = 'true'`,
          sql`${growthEvents.revokedAt} = ${marker.revokedAt}::timestamptz`,
        ));
        let available = Math.max(0, 10 - Number(total?.value ?? 0));
        for (const row of growth) {
          if (row.points > available) continue;
          await tx.update(growthEvents).set({ revokedAt: null, revokedReason: "", metadata: sql`${growthEvents.metadata} - ${growthMarker}` })
            .where(eq(growthEvents.id, row.id));
          available -= row.points;
        }
      }
      restoredUsers.add(current.userId);
      break;
    }
  }
  return [...restoredUsers];
}

/** The caller must lock or update the comment row before invoking this helper. */
export async function revokeCommentCircleContributionFact(
  tx: DatabaseTransaction,
  input: { commentId: string; userId: string; revokedAt: Date },
) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`circle-contribution:${input.userId}`}))`);
  const revoked = await tx.update(circleContributionEvents).set({ revokedAt: input.revokedAt }).where(and(
    eq(circleContributionEvents.entityType, "comment"),
    eq(circleContributionEvents.entityId, input.commentId),
    eq(circleContributionEvents.userId, input.userId),
    isNull(circleContributionEvents.revokedAt),
  )).returning({ id: circleContributionEvents.id });
  if (revoked.length) await tx.update(growthEvents).set({
    revokedAt: input.revokedAt, revokedReason: "关联评论已删除",
  }).where(and(
    eq(growthEvents.sourceType, "circle_contribution"),
    inArray(growthEvents.sourceId, revoked.map(item => item.id)),
    isNull(growthEvents.revokedAt),
  ));
  return revoked.length;
}
