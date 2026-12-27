import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";

import type {
  PromotionCampaignViewModel,
  PromotionStatus,
  PromotionTargeting,
} from "@/lib/promotion";
import { ApiError } from "@/lib/server/api-response";
import {
  getDatabase,
  type DatabaseTransaction,
} from "@/lib/server/db/client";
import {
  adCampaigns,
  adCreatives,
  adPlacements,
  notifications,
  platformAuditLogs,
  posts,
  promotionCreditBuckets,
  promotionCreditEntries,
  promotionEvents,
  promotionOrders,
} from "@/lib/server/db/schema";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import { getMembershipForUser } from "@/lib/server/membership";
import {
  getPromotionCreditBalance,
  preparePromotionCredits,
  releasePromotionCreditsInTransaction,
  reservePromotionCreditsInTransaction,
} from "@/lib/server/promotion-credits";

function toViewModel(row: {
  order: typeof promotionOrders.$inferSelect;
  postTitle: string;
}): PromotionCampaignViewModel {
  return {
    id: row.order.id,
    postId: row.order.postId,
    postTitle: row.postTitle,
    status: row.order.status,
    requestedImpressions: row.order.requestedImpressions,
    reservedImpressions: row.order.reservedImpressions,
    deliveredImpressions: row.order.deliveredImpressions,
    releasedImpressions: row.order.releasedImpressions,
    targeting: row.order.targeting,
    reviewNote: row.order.reviewNote,
    startsAt: row.order.startsAt?.toISOString() ?? null,
    endsAt: row.order.endsAt?.toISOString() ?? null,
    createdAt: row.order.createdAt.toISOString(),
  };
}

async function loadPromotion(orderId: string) {
  const [row] = await getDatabase()
    .select({ order: promotionOrders, postTitle: posts.title })
    .from(promotionOrders)
    .innerJoin(posts, eq(posts.id, promotionOrders.postId))
    .where(eq(promotionOrders.id, orderId))
    .limit(1);
  if (!row) throw new ApiError(404, "promotion_not_found", "推广申请不存在。");
  return toViewModel(row);
}

export async function listUserPromotions(userId: string) {
  const [rows, credits] = await Promise.all([
    getDatabase()
      .select({ order: promotionOrders, postTitle: posts.title })
      .from(promotionOrders)
      .innerJoin(posts, eq(posts.id, promotionOrders.postId))
      .where(eq(promotionOrders.createdBy, userId))
      .orderBy(desc(promotionOrders.createdAt))
      .limit(50),
    getPromotionCreditBalance(userId),
  ]);
  return { items: rows.map(toViewModel), credits };
}

export async function createPromotionDraft(input: {
  userId: string;
  postId: string;
  requestedImpressions: number;
  targeting: PromotionTargeting;
  startsAt?: Date | null;
  endsAt?: Date | null;
  idempotencyKey: string;
}) {
  if (![500, 2_000, 10_000].includes(input.requestedImpressions)) {
    throw new ApiError(
      400,
      "invalid_promotion_size",
      "首期推广仅支持 500、2,000 或 10,000 次有效展示。",
    );
  }
  const now = new Date();
  const startsAt = input.startsAt ?? now;
  const endsAt = input.endsAt ?? new Date(startsAt.getTime() + 7 * 24 * 60 * 60 * 1_000);
  if (startsAt < new Date(now.getTime() - 60_000)) {
    throw new ApiError(400, "invalid_promotion_schedule", "推广开始时间不能早于当前时间。");
  }
  if (startsAt > new Date(now.getTime() + 30 * 24 * 60 * 60 * 1_000)) {
    throw new ApiError(400, "invalid_promotion_schedule", "推广最晚只能提前 30 天安排。");
  }
  if (endsAt <= startsAt || endsAt > new Date(startsAt.getTime() + 14 * 24 * 60 * 60 * 1_000)) {
    throw new ApiError(400, "invalid_promotion_schedule", "单次推广时长应在 14 天以内。");
  }
  const db = getDatabase();
  const [post] = await db
    .select()
    .from(posts)
    .where(
      and(
        eq(posts.id, input.postId),
        eq(posts.authorId, input.userId),
        eq(posts.publicationState, "published"),
        eq(posts.auditStatus, "approved"),
        isNull(posts.deletedAt),
      ),
    )
    .limit(1);
  if (!post) {
    throw new ApiError(
      404,
      "promotable_post_not_found",
      "只能推广本人已发布且审核通过的帖子。",
    );
  }
  const existing = await db
    .select({ id: promotionOrders.id, createdBy: promotionOrders.createdBy })
    .from(promotionOrders)
    .where(eq(promotionOrders.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing.length) {
    if (existing[0].createdBy !== input.userId) {
      throw new ApiError(409, "idempotency_conflict", "幂等键已被其他申请使用。");
    }
    return loadPromotion(existing[0].id);
  }
  const created = await db.transaction(async (tx) => {
    const [campaign] = await tx
      .insert(adCampaigns)
      .values({
        createdBy: input.userId,
        name: `帖子推广：${post.title.slice(0, 40) || post.id}`,
        status: "draft",
        budgetMinor: 0,
        startsAt,
        endsAt,
        targeting: {
          campus: input.targeting.campus ?? null,
          topics: input.targeting.topics ?? [],
          interests: input.targeting.interests ?? [],
        },
      })
      .returning();
    const [creative] = await tx
      .insert(adCreatives)
      .values({
        campaignId: campaign.id,
        postId: post.id,
        title: post.title || "校园内容推广",
        body: post.summary || post.body.slice(0, 180),
        disclosureLabel: "推广",
        status: "draft",
      })
      .returning();
    await tx.insert(adPlacements).values({
      campaignId: campaign.id,
      creativeId: creative.id,
      placement: "feed",
      status: "draft",
      maxFrequencyPerDay: 1,
      startsAt,
      endsAt,
    });
    const [order] = await tx
      .insert(promotionOrders)
      .values({
        createdBy: input.userId,
        postId: post.id,
        campaignId: campaign.id,
        status: "draft",
        requestedImpressions: input.requestedImpressions,
        targeting: input.targeting,
        startsAt,
        endsAt,
        idempotencyKey: input.idempotencyKey,
      })
      .returning();
    return order;
  });
  return loadPromotion(created.id);
}

export async function submitPromotion(input: {
  userId: string;
  promotionOrderId: string;
}) {
  if (!(await isPlatformFeatureEnabled("paidPromotion"))) {
    throw new ApiError(409, "paid_promotion_disabled", "帖子推广暂未开放购买。");
  }
  await preparePromotionCredits(input.userId);
  const now = new Date();
  await getDatabase().transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(promotionOrders)
      .where(
        and(
          eq(promotionOrders.id, input.promotionOrderId),
          eq(promotionOrders.createdBy, input.userId),
        ),
      )
      .for("update")
      .limit(1);
    if (!order) throw new ApiError(404, "promotion_not_found", "推广申请不存在。");
    if (order.status === "pending_review") return;
    if (order.status !== "draft") {
      throw new ApiError(409, "promotion_not_submittable", "当前推广状态不能送审。");
    }
    await reservePromotionCreditsInTransaction(tx, {
      userId: input.userId,
      promotionOrderId: order.id,
      amount: order.requestedImpressions,
    });
    await tx
      .update(promotionOrders)
      .set({ status: "pending_review", updatedAt: now })
      .where(
        and(
          eq(promotionOrders.id, order.id),
          eq(promotionOrders.status, "draft"),
        ),
      );
    if (order.campaignId) {
      await tx
        .update(adCampaigns)
        .set({ status: "pending_review", updatedAt: now })
        .where(eq(adCampaigns.id, order.campaignId));
      await tx
        .update(adCreatives)
        .set({ status: "pending_review", updatedAt: now })
        .where(eq(adCreatives.campaignId, order.campaignId));
    }
  });
  return loadPromotion(input.promotionOrderId);
}

export async function cancelPromotion(input: {
  userId: string;
  promotionOrderId: string;
}) {
  const now = new Date();
  await getDatabase().transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(promotionOrders)
      .where(
        and(
          eq(promotionOrders.id, input.promotionOrderId),
          eq(promotionOrders.createdBy, input.userId),
        ),
      )
      .for("update")
      .limit(1);
    if (!order) throw new ApiError(404, "promotion_not_found", "推广申请不存在。");
    if (["completed", "rejected", "cancelled"].includes(order.status)) return;
    await releasePromotionCreditsInTransaction(tx, {
      userId: input.userId,
      promotionOrderId: order.id,
      reason: "cancelled",
    });
    await tx
      .update(promotionOrders)
      .set({ status: "cancelled", updatedAt: now })
      .where(eq(promotionOrders.id, order.id));
    if (order.campaignId) {
      await tx
        .update(adCampaigns)
        .set({ status: "ended", updatedAt: now })
        .where(eq(adCampaigns.id, order.campaignId));
      await tx
        .update(adPlacements)
        .set({ status: "ended", updatedAt: now })
        .where(eq(adPlacements.campaignId, order.campaignId));
    }
  });
  return loadPromotion(input.promotionOrderId);
}

export async function syncPromotionReview(input: {
  actorStaffId: string;
  campaignId: string;
  status: "approved" | "active" | "paused" | "ended" | "rejected";
  reason: string;
}) {
  return getDatabase().transaction((tx) =>
    syncPromotionReviewInTransaction(tx, input),
  );
}

export async function syncPromotionReviewInTransaction(
  tx: DatabaseTransaction,
  input: {
    actorStaffId: string;
    campaignId: string;
    status: "approved" | "active" | "paused" | "ended" | "rejected";
    reason: string;
  },
) {
  const [order] = await tx
    .select()
    .from(promotionOrders)
    .where(eq(promotionOrders.campaignId, input.campaignId))
    .for("update")
    .limit(1);
  if (!order) return;
  const status: PromotionStatus =
    input.status === "ended"
      ? "completed"
      : input.status;
  if (input.status === "rejected" || input.status === "ended") {
    await releasePromotionCreditsInTransaction(tx, {
      userId: order.createdBy,
      promotionOrderId: order.id,
      reason: input.status === "rejected" ? "rejected" : "underdelivered",
    });
  }
  const now = new Date();
  await tx
      .update(promotionOrders)
      .set({ status, reviewNote: input.reason, updatedAt: now })
      .where(eq(promotionOrders.id, order.id));
  await tx
      .insert(notifications)
      .values({
        recipientId: order.createdBy,
        category: "system",
        eventKey: `promotion-status:${order.id}:${status}`,
        entityType: "promotion",
        entityId: order.id,
        title:
          status === "rejected"
            ? "推广申请未通过"
            : status === "active"
              ? "推广已开始展示"
              : status === "completed"
                ? "推广已结束"
                : "推广状态已更新",
        body: input.reason,
      })
      .onConflictDoNothing();
  await tx.insert(platformAuditLogs).values({
    actorStaffId: input.actorStaffId,
    capability: input.status === "rejected" || input.status === "approved" ? "ad.review" : "ad.manage",
    action: "promotion.status_updated",
    scopeType: "global",
    targetType: "promotion",
    targetId: order.id,
    reason: input.reason,
    metadata: { before: order.status, after: status },
  });
}

export async function recordValidPromotionImpression(input: {
  promotionOrderId: string;
  viewerId: string;
  eventKey: string;
  visibleRatio: number;
  visibleMs: number;
}) {
  if (input.visibleRatio < 0.5 || input.visibleMs < 1_000) {
    return { counted: false, reason: "visibility" };
  }
  const db = getDatabase();
  const membership = await getMembershipForUser(input.viewerId);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1_000);
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(promotionOrders)
      .where(eq(promotionOrders.id, input.promotionOrderId))
      .for("update")
      .limit(1);
    const now = new Date();
    if (
      !order ||
      order.status !== "active" ||
      (order.startsAt && order.startsAt > now) ||
      (order.endsAt && order.endsAt <= now)
    ) return { counted: false, reason: "inactive" };
    const [post] = await tx
      .select({ authorId: posts.authorId })
      .from(posts)
      .where(eq(posts.id, order.postId))
      .limit(1);
    if (!post || post.authorId === input.viewerId) {
      return { counted: false, reason: post ? "author" : "missing_post" };
    }
    const duplicate = await tx
      .select({ id: promotionEvents.id })
      .from(promotionEvents)
      .where(
        and(
          eq(promotionEvents.promotionOrderId, order.id),
          eq(promotionEvents.viewerId, input.viewerId),
          eq(promotionEvents.eventType, "impression"),
          eq(promotionEvents.eligible, true),
          gt(promotionEvents.createdAt, since),
        ),
      )
      .limit(1);
    if (duplicate.length) return { counted: false, reason: "duplicate" };
    const [daily] = await tx
      .select({ total: count() })
      .from(promotionEvents)
      .where(
        and(
          eq(promotionEvents.viewerId, input.viewerId),
          eq(promotionEvents.eventType, "impression"),
          eq(promotionEvents.eligible, true),
          gt(promotionEvents.createdAt, since),
        ),
      );
    if (Number(daily?.total ?? 0) >= membership.limits.sitePromotionDailyLimit) {
      return { counted: false, reason: "frequency" };
    }
    const reservations = (await tx
      .select({
        bucketId: promotionCreditEntries.bucketId,
        amount: sql<number>`coalesce(sum(${promotionCreditEntries.reservedDelta}), 0)`,
      })
      .from(promotionCreditEntries)
      .where(eq(promotionCreditEntries.promotionOrderId, order.id))
      .groupBy(promotionCreditEntries.bucketId))
      .filter((item) => Number(item.amount) > 0);
    const selected = reservations[0];
    if (!selected) {
      return { counted: false, reason: "credit_exhausted" };
    }
    const [bucket] = await tx
      .select({ id: promotionCreditBuckets.id, reserved: promotionCreditBuckets.reserved })
      .from(promotionCreditBuckets)
      .where(eq(promotionCreditBuckets.id, selected.bucketId))
      .for("update")
      .limit(1);
    if (!bucket || bucket.reserved <= 0) {
      return { counted: false, reason: "credit_exhausted" };
    }
    const [event] = await tx.insert(promotionEvents).values({
      promotionOrderId: order.id,
      eventType: "impression",
      eventKey: input.eventKey,
      viewerId: input.viewerId,
      eligible: true,
      visiblePermille: Math.round(input.visibleRatio * 1_000),
      visibleMs: input.visibleMs,
      metadata: { validity: "50_percent_for_1_second" },
    })
    .onConflictDoNothing()
    .returning({ id: promotionEvents.id });
    if (!event) return { counted: false, reason: "duplicate_event" };
    await tx
      .update(promotionCreditBuckets)
      .set({
        reserved: sql`${promotionCreditBuckets.reserved} - 1`,
        consumed: sql`${promotionCreditBuckets.consumed} + 1`,
        updatedAt: now,
      })
      .where(eq(promotionCreditBuckets.id, bucket.id));
    await tx.insert(promotionCreditEntries).values({
      bucketId: bucket.id,
      userId: order.createdBy,
      promotionOrderId: order.id,
      eventType: "consume",
      reservedDelta: -1,
      consumedDelta: 1,
      idempotencyKey: `promotion-consume:${input.eventKey}`,
    });
    const delivered = order.deliveredImpressions + 1;
    const completed = delivered >= order.requestedImpressions;
    await tx
      .update(promotionOrders)
      .set({
        deliveredImpressions: delivered,
        status: completed ? "completed" : "active",
        updatedAt: now,
      })
      .where(eq(promotionOrders.id, order.id));
    if (completed && order.campaignId) {
      await tx
        .update(adCampaigns)
        .set({ status: "ended", updatedAt: now })
        .where(eq(adCampaigns.id, order.campaignId));
      await tx
        .update(adPlacements)
        .set({ status: "ended", updatedAt: now })
        .where(eq(adPlacements.campaignId, order.campaignId));
      await tx
        .insert(notifications)
        .values({
          recipientId: order.createdBy,
          category: "system",
          eventKey: `promotion-completed:${order.id}`,
          entityType: "promotion",
          entityId: order.id,
          title: "推广展示已完成",
          body: `已完成 ${delivered} 次有效展示，未消耗的额度不会扣除。`,
        })
        .onConflictDoNothing();
    }
    return { counted: true, reason: "valid" };
  });
}
