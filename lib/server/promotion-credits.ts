import { and, asc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";

import type { PromotionCreditBalance } from "@/lib/promotion";
import { ApiError } from "@/lib/server/api-response";
import {
  getDatabase,
  type DatabaseTransaction,
} from "@/lib/server/db/client";
import {
  commerceProducts,
  commerceSubscriptions,
  promotionCreditBuckets,
  promotionCreditEntries,
  promotionOrders,
} from "@/lib/server/db/schema";

const MONTH_MS = 30 * 24 * 60 * 60 * 1_000;

export async function ensureCurrentProPromotionCredit(
  userId: string,
  now = new Date(),
) {
  const db = getDatabase();
  const subscriptions = await db
    .select({
      id: commerceSubscriptions.id,
      startsAt: commerceSubscriptions.startsAt,
      currentPeriodEnd: commerceSubscriptions.currentPeriodEnd,
    })
    .from(commerceSubscriptions)
    .innerJoin(
      commerceProducts,
      eq(commerceProducts.id, commerceSubscriptions.productId),
    )
    .where(
      and(
        eq(commerceSubscriptions.userId, userId),
        eq(commerceSubscriptions.status, "active"),
        gt(commerceSubscriptions.currentPeriodEnd, now),
        eq(commerceProducts.entitlementKey, "personal.pro"),
      ),
    );

  for (const subscription of subscriptions) {
    const periodIndex = Math.max(
      0,
      Math.floor((now.getTime() - subscription.startsAt.getTime()) / MONTH_MS),
    );
    const expiresAt = new Date(
      Math.min(
        subscription.currentPeriodEnd.getTime(),
        subscription.startsAt.getTime() + (periodIndex + 1) * MONTH_MS,
      ),
    );
    const sourceId = `${subscription.id}:period:${periodIndex}`;
    await db.transaction(async (tx) => {
      const [bucket] = await tx
        .insert(promotionCreditBuckets)
        .values({
          userId,
          source: "subscription",
          sourceId,
          granted: 1_000,
          available: 1_000,
          expiresAt,
        })
        .onConflictDoNothing()
        .returning();
      if (!bucket) return;
      await tx.insert(promotionCreditEntries).values({
        bucketId: bucket.id,
        userId,
        eventType: "grant",
        availableDelta: 1_000,
        idempotencyKey: `pro-period-grant:${sourceId}`,
        metadata: { expiresAt: expiresAt.toISOString() },
      });
    });
  }
}

async function expireAvailableCredits(userId: string, now = new Date()) {
  const db = getDatabase();
  const rows = await db
    .select({ id: promotionCreditBuckets.id })
    .from(promotionCreditBuckets)
    .where(
      and(
        eq(promotionCreditBuckets.userId, userId),
        gt(promotionCreditBuckets.available, 0),
        lte(promotionCreditBuckets.expiresAt, now),
      ),
    );
  for (const row of rows) {
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(promotionCreditBuckets)
        .where(eq(promotionCreditBuckets.id, row.id))
        .for("update")
        .limit(1);
      if (
        !current ||
        current.available <= 0 ||
        !current.expiresAt ||
        current.expiresAt > now
      ) return;
      await tx
        .update(promotionCreditBuckets)
        .set({ available: 0, updatedAt: now })
        .where(eq(promotionCreditBuckets.id, row.id));
      await tx
        .insert(promotionCreditEntries)
        .values({
          bucketId: row.id,
          userId,
          eventType: "expire",
          availableDelta: -current.available,
          idempotencyKey: `credit-expire:${row.id}`,
          metadata: { expiredAt: now.toISOString() },
        })
        .onConflictDoNothing();
    });
  }
}

export async function getPromotionCreditBalance(
  userId: string,
  now = new Date(),
): Promise<PromotionCreditBalance> {
  await ensureCurrentProPromotionCredit(userId, now);
  await expireAvailableCredits(userId, now);
  const [totals] = await getDatabase()
    .select({
      available: sql<number>`coalesce(sum(${promotionCreditBuckets.available}), 0)`,
      reserved: sql<number>`coalesce(sum(${promotionCreditBuckets.reserved}), 0)`,
      consumed: sql<number>`coalesce(sum(${promotionCreditBuckets.consumed}), 0)`,
      purchasedAvailable: sql<number>`coalesce(sum(case when ${promotionCreditBuckets.source} = 'purchase' then ${promotionCreditBuckets.available} else 0 end), 0)`,
      subscriptionAvailable: sql<number>`coalesce(sum(case when ${promotionCreditBuckets.source} = 'subscription' then ${promotionCreditBuckets.available} else 0 end), 0)`,
    })
    .from(promotionCreditBuckets)
    .where(eq(promotionCreditBuckets.userId, userId));
  return {
    available: Number(totals?.available ?? 0),
    reserved: Number(totals?.reserved ?? 0),
    consumed: Number(totals?.consumed ?? 0),
    purchasedAvailable: Number(totals?.purchasedAvailable ?? 0),
    subscriptionAvailable: Number(totals?.subscriptionAvailable ?? 0),
  };
}

export async function reservePromotionCredits(input: {
  userId: string;
  promotionOrderId: string;
  amount: number;
}) {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new ApiError(400, "invalid_promotion_amount", "推广展示数必须为正整数。");
  }
  await preparePromotionCredits(input.userId);
  await getDatabase().transaction((tx) =>
    reservePromotionCreditsInTransaction(tx, input),
  );
}

export async function preparePromotionCredits(userId: string) {
  await ensureCurrentProPromotionCredit(userId);
  await expireAvailableCredits(userId);
}

export async function reservePromotionCreditsInTransaction(
  tx: DatabaseTransaction,
  input: {
    userId: string;
    promotionOrderId: string;
    amount: number;
  },
) {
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
    if (order.reservedImpressions >= input.amount) return;
    if (order.reservedImpressions > 0) {
      throw new ApiError(409, "promotion_already_reserved", "该推广申请已预占额度。");
    }
    const now = new Date();
    const buckets = await tx
      .select()
      .from(promotionCreditBuckets)
      .where(
        and(
          eq(promotionCreditBuckets.userId, input.userId),
          gt(promotionCreditBuckets.available, 0),
          or(
            isNull(promotionCreditBuckets.expiresAt),
            gt(promotionCreditBuckets.expiresAt, now),
          ),
        ),
      )
      .orderBy(
        sql`${promotionCreditBuckets.expiresAt} asc nulls last`,
        asc(promotionCreditBuckets.createdAt),
      )
      .for("update");
    const available = buckets.reduce((sum, item) => sum + item.available, 0);
    if (available < input.amount) {
      throw new ApiError(
        409,
        "promotion_credit_insufficient",
        `推广额度不足，当前可用 ${available} 次。`,
      );
    }
    let remaining = input.amount;
    for (const bucket of buckets) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, bucket.available);
      await tx
        .update(promotionCreditBuckets)
        .set({
          available: sql`${promotionCreditBuckets.available} - ${take}`,
          reserved: sql`${promotionCreditBuckets.reserved} + ${take}`,
          updatedAt: now,
        })
        .where(eq(promotionCreditBuckets.id, bucket.id));
      await tx.insert(promotionCreditEntries).values({
        bucketId: bucket.id,
        userId: input.userId,
        promotionOrderId: input.promotionOrderId,
        eventType: "reserve",
        availableDelta: -take,
        reservedDelta: take,
        idempotencyKey: `promotion-reserve:${input.promotionOrderId}:${bucket.id}`,
      });
      remaining -= take;
    }
    await tx
      .update(promotionOrders)
      .set({ reservedImpressions: input.amount, updatedAt: now })
      .where(eq(promotionOrders.id, input.promotionOrderId));
}

export async function consumePromotionCredit(input: {
  userId: string;
  promotionOrderId: string;
  eventKey: string;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const [order] = await tx
      .select({ id: promotionOrders.id })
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
    const existing = await tx
      .select({ id: promotionCreditEntries.id })
      .from(promotionCreditEntries)
      .where(eq(promotionCreditEntries.idempotencyKey, `promotion-consume:${input.eventKey}`))
      .limit(1);
    if (existing.length) return false;
    const reservations = (await tx
      .select({
        bucketId: promotionCreditEntries.bucketId,
        amount: sql<number>`coalesce(sum(${promotionCreditEntries.reservedDelta}), 0)`,
      })
      .from(promotionCreditEntries)
      .where(eq(promotionCreditEntries.promotionOrderId, input.promotionOrderId))
      .groupBy(promotionCreditEntries.bucketId))
      .filter((item) => Number(item.amount) > 0);
    const selected = reservations[0];
    if (!selected) {
      throw new ApiError(409, "promotion_credit_exhausted", "该推广计划已无可扣减额度。");
    }
    const now = new Date();
    const [updated] = await tx
      .update(promotionCreditBuckets)
      .set({
        reserved: sql`${promotionCreditBuckets.reserved} - 1`,
        consumed: sql`${promotionCreditBuckets.consumed} + 1`,
        updatedAt: now,
      })
      .where(
        and(
          eq(promotionCreditBuckets.id, selected.bucketId),
          gt(promotionCreditBuckets.reserved, 0),
        ),
      )
      .returning({ id: promotionCreditBuckets.id });
    if (!updated)
      throw new ApiError(409, "promotion_credit_exhausted", "该推广计划已无可扣减额度。");
    await tx.insert(promotionCreditEntries).values({
      bucketId: selected.bucketId,
      userId: input.userId,
      promotionOrderId: input.promotionOrderId,
      eventType: "consume",
      reservedDelta: -1,
      consumedDelta: 1,
      idempotencyKey: `promotion-consume:${input.eventKey}`,
    });
    return true;
  });
}

export async function releasePromotionCredits(input: {
  userId: string;
  promotionOrderId: string;
  reason: "rejected" | "cancelled" | "underdelivered";
}) {
  return getDatabase().transaction((tx) =>
    releasePromotionCreditsInTransaction(tx, input),
  );
}

export async function releasePromotionCreditsInTransaction(
  tx: DatabaseTransaction,
  input: {
    userId: string;
    promotionOrderId: string;
    reason: "rejected" | "cancelled" | "underdelivered";
  },
) {
    const [order] = await tx
      .select({ id: promotionOrders.id })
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
    const reservations = (await tx
      .select({
        bucketId: promotionCreditEntries.bucketId,
        amount: sql<number>`coalesce(sum(${promotionCreditEntries.reservedDelta}), 0)`,
      })
      .from(promotionCreditEntries)
      .where(eq(promotionCreditEntries.promotionOrderId, input.promotionOrderId))
      .groupBy(promotionCreditEntries.bucketId))
      .map((item) => ({ ...item, amount: Number(item.amount) }))
      .filter((item) => item.amount > 0);
    if (!reservations.length) return 0;
    const now = new Date();
    let released = 0;
    for (const reservation of reservations) {
      const [bucket] = await tx
        .select()
        .from(promotionCreditBuckets)
        .where(eq(promotionCreditBuckets.id, reservation.bucketId))
        .for("update")
        .limit(1);
      if (!bucket) continue;
      const releaseAmount = Math.min(reservation.amount, bucket.reserved);
      if (releaseAmount <= 0) continue;
      const canReturn = !bucket.expiresAt || bucket.expiresAt > now;
      await tx
        .update(promotionCreditBuckets)
        .set({
          available: canReturn
            ? sql`${promotionCreditBuckets.available} + ${releaseAmount}`
            : promotionCreditBuckets.available,
          reserved: sql`${promotionCreditBuckets.reserved} - ${releaseAmount}`,
          updatedAt: now,
        })
        .where(eq(promotionCreditBuckets.id, bucket.id));
      await tx.insert(promotionCreditEntries).values({
        bucketId: bucket.id,
        userId: input.userId,
        promotionOrderId: input.promotionOrderId,
        eventType: canReturn ? "release" : "expire",
        availableDelta: canReturn ? releaseAmount : 0,
        reservedDelta: -releaseAmount,
        idempotencyKey: `promotion-release:${input.promotionOrderId}:${bucket.id}:${input.reason}`,
        metadata: { reason: input.reason },
      });
      released += releaseAmount;
    }
    await tx
      .update(promotionOrders)
      .set({
        releasedImpressions: sql`${promotionOrders.releasedImpressions} + ${released}`,
        updatedAt: now,
      })
      .where(eq(promotionOrders.id, input.promotionOrderId));
    return released;
}
