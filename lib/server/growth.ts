import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  sql,
  sum,
} from "drizzle-orm";

import {
  growthSummary,
  type GrowthEventViewModel,
} from "@/lib/identity-recognition";
import { getDatabase, withDatabaseReadRetry, type DatabaseTransaction } from "@/lib/server/db/client";
import {
  growthEvents,
  profiles,
  userGrowthSummaries,
} from "@/lib/server/db/schema";
import { syncUserMissions } from "@/lib/server/missions";
import { campusDayRange } from "@/lib/campus-time";

export async function recalculateGrowthSummary(userId: string) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    // A read followed by an upsert is not atomic on its own: an older sum can
    // otherwise overwrite a newer one when two mutations finish out of order.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('growth-summary'), hashtext(${userId}))`);
    const [row] = await tx
      .select({ value: sum(growthEvents.points) })
      .from(growthEvents)
      .where(
        and(eq(growthEvents.userId, userId), isNull(growthEvents.revokedAt)),
      );
    const score = Math.max(0, Number(row?.value ?? 0));
    const [saved] = await tx
      .insert(userGrowthSummaries)
      .values({ userId, score, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: userGrowthSummaries.userId,
        set: { score, updatedAt: new Date() },
      })
      .returning();
    return growthSummary(saved?.score ?? score, saved?.updatedAt ?? new Date());
  });
}

export async function recordGrowthEvent(input: {
  userId: string;
  eventKey: string;
  type: string;
  points: number;
  description: string;
  sourceType?: string;
  sourceId?: string;
  dailyCap?: number;
  occurredAt?: Date;
  metadata?: Record<string, string | number | boolean | null>;
}) {
  const db = getDatabase();
  const occurredAt = input.occurredAt ?? new Date();
  let points = Math.max(0, Math.floor(input.points));
  if (!points) return false;
  if (input.dailyCap) {
    const { start, end } = campusDayRange(occurredAt);
    const [row] = await db
      .select({ value: sum(growthEvents.points) })
      .from(growthEvents)
      .where(
        and(
          eq(growthEvents.userId, input.userId),
          eq(growthEvents.type, input.type),
          isNull(growthEvents.revokedAt),
          gte(growthEvents.occurredAt, start),
          lt(growthEvents.occurredAt, end),
        ),
      );
    points = Math.min(
      points,
      Math.max(0, input.dailyCap - Number(row?.value ?? 0)),
    );
    if (!points) {
      // The last allowed event may have committed before its summary/mission
      // writes failed. Reconcile facts even when a retry now reaches the cap.
      await recalculateGrowthSummary(input.userId);
      await syncUserMissions(input.userId, occurredAt);
      return false;
    }
  }
  const [created] = await db
    .insert(growthEvents)
    .values({
      userId: input.userId,
      eventKey: input.eventKey,
      type: input.type,
      points,
      description: input.description,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      occurredAt,
      metadata: input.metadata ?? {},
    })
    .onConflictDoNothing()
    .returning();
  // An idempotent event can already exist while its derived writes are still
  // missing. Replaying only those writes does not grant another growth event.
  await recalculateGrowthSummary(input.userId);
  await syncUserMissions(input.userId, occurredAt);
  return Boolean(created);
}

export async function revokeGrowthBySource(input: {
  sourceType: string;
  sourceId: string;
  reason: string;
}) {
  const db = getDatabase();
  const rows = await db
    .update(growthEvents)
    .set({ revokedAt: new Date(), revokedReason: input.reason })
    .where(
      and(
        eq(growthEvents.sourceType, input.sourceType),
        eq(growthEvents.sourceId, input.sourceId),
        isNull(growthEvents.revokedAt),
      ),
    )
    .returning({ userId: growthEvents.userId });
  for (const userId of [...new Set(rows.map((row) => row.userId))]) {
    await recalculateGrowthSummary(userId);
    await syncUserMissions(userId);
  }
  return rows.length;
}

export async function revokeGrowthEvent(input: {
  eventId: string;
  reason: string;
}) {
  const db = getDatabase();
  const [updated] = await db
    .update(growthEvents)
    .set({ revokedAt: new Date(), revokedReason: input.reason })
    .where(and(eq(growthEvents.id, input.eventId), isNull(growthEvents.revokedAt)))
    .returning({ userId: growthEvents.userId });
  if (!updated) return false;
  await recalculateGrowthSummary(updated.userId);
  await syncUserMissions(updated.userId);
  return true;
}

export async function readGrowth(userId: string, includeEvents = false) {
  const db = getDatabase();
  const [summaryRow, eventRows] = await withDatabaseReadRetry(async () =>
    Promise.all([
      db
        .select()
        .from(userGrowthSummaries)
        .where(eq(userGrowthSummaries.userId, userId))
        .limit(1)
        .then((items) => items[0] ?? null),
      includeEvents
        ? db
            .select()
            .from(growthEvents)
            .where(eq(growthEvents.userId, userId))
            .orderBy(desc(growthEvents.occurredAt))
            .limit(100)
        : Promise.resolve([]),
    ]),
  );
  const summary = summaryRow
    ? growthSummary(summaryRow.score, summaryRow.updatedAt)
    : await recalculateGrowthSummary(userId);
  const events: GrowthEventViewModel[] = eventRows.map((event) => ({
    id: event.id,
    eventKey: event.eventKey,
    type: event.type,
    points: event.points,
    description: event.description,
    sourceType: event.sourceType,
    sourceId: event.sourceId,
    occurredAt: event.occurredAt.toISOString(),
    revokedAt: event.revokedAt?.toISOString() ?? null,
    revokedReason: event.revokedReason,
  }));
  return { summary, events };
}

export async function getPublicGrowthStages(userIds: string[]) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return new Map<string, ReturnType<typeof growthSummary>>();
  const rows = await getDatabase()
    .select()
    .from(userGrowthSummaries)
    .where(inArray(userGrowthSummaries.userId, ids));
  return new Map(
    ids.map((id) => {
      const row = rows.find((item) => item.userId === id);
      return [id, growthSummary(row?.score ?? 0, row?.updatedAt ?? null)] as const;
    }),
  );
}

export async function recordProfileCompletionGrowth(userId: string) {
  const [profile] = await getDatabase()
    .select({
      nickname: profiles.nickname,
      bio: profiles.bio,
      college: profiles.college,
      year: profiles.year,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  if (!profile?.nickname || !profile.bio || !profile.college || !profile.year)
    return false;
  return recordGrowthEvent({
    userId,
    eventKey: `growth:profile-complete:${userId}`,
    type: "profile_complete",
    points: 5,
    description: "完善个人资料",
    sourceType: "profile",
    sourceId: userId,
  });
}

export function recordIdentityGrowth(userId: string, claimId: string) {
  return recordGrowthEvent({
    userId,
    eventKey: `growth:identity:${claimId}`,
    type: "identity_verified",
    points: 20,
    description: "完成有效身份认证",
    sourceType: "identity_claim",
    sourceId: claimId,
  });
}

export function recordFirstPostGrowth(userId: string, postId: string) {
  return recordGrowthEvent({
    userId,
    eventKey: `growth:first-post:${userId}`,
    type: "first_post_created",
    points: 5,
    description: "发布第一条内容",
    sourceType: "post",
    sourceId: postId,
  });
}

export function recordFirstCommentGrowth(userId: string, commentId: string) {
  return recordGrowthEvent({
    userId,
    eventKey: `growth:first-comment:${userId}`,
    type: "first_comment_created",
    points: 2,
    description: "第一次回应同学",
    sourceType: "comment",
    sourceId: commentId,
  });
}

/** Record the immutable first-comment fact in the caller's content transaction. */
export async function recordFirstCommentGrowthFact(
  tx: DatabaseTransaction,
  userId: string,
  commentId: string,
) {
  await tx.insert(growthEvents).values({
    userId,
    eventKey: `growth:first-comment:${userId}`,
    type: "first_comment_created",
    points: 2,
    description: "第一次回应同学",
    sourceType: "comment",
    sourceId: commentId,
  }).onConflictDoNothing();
}

/** Recompute derived state after the transaction has committed. */
export async function reconcileGrowthForUser(userId: string) {
  await recalculateGrowthSummary(userId);
  await syncUserMissions(userId);
}

export function recordWorkflowCompletionGrowth(
  userId: string,
  workflowId: string,
) {
  return recordGrowthEvent({
    userId,
    eventKey: `growth:workflow:${workflowId}:${userId}`,
    type: "workflow_completed",
    points: 10,
    dailyCap: 20,
    description: "完成一次双方确认的校园协作",
    sourceType: "workflow",
    sourceId: workflowId,
  });
}
