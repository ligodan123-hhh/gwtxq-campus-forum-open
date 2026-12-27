import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";

import {
  COMMERCE_CATALOG,
  type CommerceOrderViewModel,
  type CommerceProductCode,
} from "@/lib/commerce";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  capabilityEntitlementAuditLogs,
  capabilityEntitlements,
  commerceOrderItems,
  commerceOrders,
  commercePaymentEvents,
  commercePayments,
  commercePrices,
  commerceProducts,
  commerceRefunds,
  commerceSubscriptions,
  notifications,
  platformAuditLogs,
  promotionCreditBuckets,
  promotionCreditEntries,
} from "@/lib/server/db/schema";
import {
  isPlatformFeatureEnabled,
} from "@/lib/server/feature-flags";
import { getMembershipForUser } from "@/lib/server/membership";
import type { MembershipSubscriptionViewModel } from "@/lib/membership";

export function isMockCommerceEnabled() {
  const appEnvironment = process.env.APP_ENV;

  return (
    ["local", "local-test", "test"].includes(appEnvironment ?? "") &&
    (process.env.E2E_TEST_MODE === "true" ||
      appEnvironment === "local" ||
      appEnvironment === "local-test") &&
    process.env.PAYMENT_MODE === "mock" &&
    process.env.ALLOW_MOCK_PAYMENT === "true"
  );
}

function featureForProduct(code: CommerceProductCode) {
  return code.startsWith("PROMOTION_CREDIT")
    ? ("paidPromotion" as const)
    : ("personalPremium" as const);
}

export async function syncCommerceCatalog() {
  const db = getDatabase();
  await db
    .insert(commerceProducts)
    .values(
      COMMERCE_CATALOG.map((item) => ({
        code: item.code,
        name: item.name,
        description: item.description,
        kind: item.kind,
        entitlementKey: item.entitlementKey,
        requiresVerifiedOrganization: item.requiresVerifiedOrganization,
        active: false,
        metadata: { entitlementQuantity: item.entitlementQuantity },
      })),
    )
    .onConflictDoUpdate({
      target: commerceProducts.code,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        kind: sql`excluded.kind`,
        entitlementKey: sql`excluded.entitlement_key`,
        requiresVerifiedOrganization: sql`excluded.requires_verified_organization`,
        metadata: sql`excluded.metadata`,
      },
    });
  const retiredCodes = [
    "ORGANIZATION_PRO_MONTHLY",
    "ORGANIZATION_PRO_YEARLY",
    "BADGE_SHOWCASE_EXTRA_SLOT",
    "CIRCLE_EXTRA_SLOT",
  ];
  await db
    .update(commerceProducts)
    .set({
      active: false,
      metadata: { retired: true, replacement: "personal_membership" },
      updatedAt: new Date(),
    })
    .where(inArray(commerceProducts.code, retiredCodes));
  const products = await db
    .select({ id: commerceProducts.id, code: commerceProducts.code })
    .from(commerceProducts);
  const productIds = new Map(products.map((item) => [item.code, item.id]));
  await db
    .insert(commercePrices)
    .values(
      COMMERCE_CATALOG.map((item) => ({
        productId: productIds.get(item.code)!,
        billingPeriod: item.billingPeriod,
        currency: "CNY",
        amountMinor: item.amountMinor,
        active: false,
      })),
    )
    .onConflictDoUpdate({
      target: [
        commercePrices.productId,
        commercePrices.billingPeriod,
        commercePrices.currency,
      ],
      set: {
        amountMinor: sql`excluded.amount_minor`,
      },
    });
}

async function loadOrderView(orderId: string): Promise<CommerceOrderViewModel> {
  const [row] = await getDatabase()
    .select({
      order: commerceOrders,
      item: commerceOrderItems,
    })
    .from(commerceOrders)
    .innerJoin(
      commerceOrderItems,
      eq(commerceOrderItems.orderId, commerceOrders.id),
    )
    .where(eq(commerceOrders.id, orderId))
    .limit(1);
  if (!row) throw new ApiError(404, "order_not_found", "订单不存在。");
  return {
    id: row.order.id,
    productCode: row.item.productCode as CommerceProductCode,
    productName: row.item.productName,
    status: row.order.status,
    amountMinor: row.order.totalAmountMinor,
    currency: row.order.currency,
    provider: row.order.provider,
    organizationId: row.order.organizationId,
    createdAt: row.order.createdAt.toISOString(),
    paidAt: row.order.paidAt?.toISOString() ?? null,
    testMode: row.order.provider === "mock",
  };
}

export async function createCommerceOrder(input: {
  userId: string;
  productCode: CommerceProductCode;
  idempotencyKey: string;
}) {
  const requestedDefinition = COMMERCE_CATALOG.find(
    (item) => item.code === input.productCode,
  );
  if (!requestedDefinition) throw new ApiError(404, "product_not_found", "商品不存在。");
  const db = getDatabase();
  const [existing] = await db
    .select({ id: commerceOrders.id, userId: commerceOrders.userId })
    .from(commerceOrders)
    .where(eq(commerceOrders.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing) {
    if (existing.userId !== input.userId) {
      throw new ApiError(409, "idempotency_conflict", "幂等键已被其他订单使用。");
    }
    const view = await loadOrderView(existing.id);
    if (view.productCode !== input.productCode) {
      throw new ApiError(409, "idempotency_conflict", "同一幂等键不能用于不同商品。");
    }
    return view;
  }
  if (requestedDefinition.kind === "personal_subscription") {
    const membership = await getMembershipForUser(input.userId);
    if (
      membership.tier === "pro" ||
      (membership.tier === "plus" && requestedDefinition.entitlementKey === "personal.plus")
    ) {
      throw new ApiError(
        409,
        "membership_plan_already_active",
        membership.tier === "pro" && requestedDefinition.entitlementKey === "personal.plus"
          ? "Pro 有效期内不能直接降级；请先取消自动续费，到期后再选择 Plus。"
          : "当前会员方案仍在有效期内，无需重复购买。",
      );
    }
  }
  await syncCommerceCatalog();
  const testMode = isMockCommerceEnabled();
  const enabled = await isPlatformFeatureEnabled(
    featureForProduct(input.productCode),
  );
  if (!enabled && !testMode) {
    throw new ApiError(
      409,
      "commerce_not_open",
      "该商品仍处于测试准备阶段，当前无法购买。",
    );
  }
  const [catalog] = await db
    .select({ product: commerceProducts, price: commercePrices })
    .from(commerceProducts)
    .innerJoin(
      commercePrices,
      and(
        eq(commercePrices.productId, commerceProducts.id),
        eq(
          commercePrices.billingPeriod,
          COMMERCE_CATALOG.find((item) => item.code === input.productCode)!
            .billingPeriod,
        ),
      ),
    )
    .where(eq(commerceProducts.code, input.productCode))
    .limit(1);
  if (!catalog) throw new ApiError(404, "product_not_found", "商品不存在。");
  const createdId = await db.transaction(async (tx) => {
    const [order] = await tx
      .insert(commerceOrders)
      .values({
        userId: input.userId,
        organizationId: null,
        status: "pending",
        currency: catalog.price.currency,
        totalAmountMinor: catalog.price.amountMinor,
        provider: testMode ? "mock" : "future",
        idempotencyKey: input.idempotencyKey,
      })
      .onConflictDoNothing()
      .returning({ id: commerceOrders.id });
    if (!order) return null;
    await tx.insert(commerceOrderItems).values({
      orderId: order.id,
      productId: catalog.product.id,
      priceId: catalog.price.id,
      productCode: catalog.product.code,
      productName: catalog.product.name,
      quantity: 1,
      unitAmountMinor: catalog.price.amountMinor,
      entitlementKey: catalog.product.entitlementKey,
    });
    return order.id;
  });
  if (createdId) return loadOrderView(createdId);
  const [raced] = await db
    .select({ id: commerceOrders.id, userId: commerceOrders.userId })
    .from(commerceOrders)
    .where(eq(commerceOrders.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (!raced || raced.userId !== input.userId) {
    throw new ApiError(
      409,
      "idempotency_conflict",
      "幂等键已被其他订单使用。",
    );
  }
  const racedView = await loadOrderView(raced.id);
  if (racedView.productCode !== input.productCode) {
    throw new ApiError(409, "idempotency_conflict", "同一幂等键不能用于不同商品。");
  }
  return racedView;
}

function periodEnd(period: "none" | "month" | "year", now: Date) {
  if (period === "none") return null;
  return new Date(
    now.getTime() + (period === "year" ? 365 : 30) * 24 * 60 * 60 * 1_000,
  );
}

export async function completeMockPayment(input: {
  orderId: string;
  userId: string;
  idempotencyKey: string;
}) {
  if (!isMockCommerceEnabled()) {
    throw new ApiError(
      403,
      "mock_payment_unavailable",
      "Mock Payment 只允许在自动化测试环境使用。",
    );
  }
  const db = getDatabase();
  const [loaded] = await db
    .select({
      order: commerceOrders,
      item: commerceOrderItems,
      product: commerceProducts,
      price: commercePrices,
    })
    .from(commerceOrders)
    .innerJoin(
      commerceOrderItems,
      eq(commerceOrderItems.orderId, commerceOrders.id),
    )
    .innerJoin(
      commerceProducts,
      eq(commerceProducts.id, commerceOrderItems.productId),
    )
    .innerJoin(commercePrices, eq(commercePrices.id, commerceOrderItems.priceId))
    .where(eq(commerceOrders.id, input.orderId))
    .limit(1);
  if (!loaded || loaded.order.userId !== input.userId) {
    throw new ApiError(404, "order_not_found", "订单不存在。");
  }
  if (loaded.order.status === "paid") return loadOrderView(input.orderId);
  if (loaded.order.status !== "pending") {
    throw new ApiError(409, "order_not_payable", "当前订单状态不能支付。");
  }
  const now = new Date();
  const expiry = periodEnd(loaded.price.billingPeriod, now);
  const definition = COMMERCE_CATALOG.find(
    (item) => item.code === loaded.item.productCode,
  );
  if (!definition) {
    throw new ApiError(
      409,
      "retired_product",
      "该历史商品已停止销售，不能继续完成支付。",
    );
  }
  await db.transaction(async (tx) => {
    const [payment] = await tx
      .insert(commercePayments)
      .values({
        orderId: loaded.order.id,
        provider: "mock",
        providerPaymentId: `mock:${loaded.order.id}`,
        status: "succeeded",
        currency: loaded.order.currency,
        amountMinor: loaded.order.totalAmountMinor,
        idempotencyKey: input.idempotencyKey,
        succeededAt: now,
      })
      .onConflictDoNothing()
      .returning();
    const existingPayment =
      payment ??
      (
        await tx
          .select()
          .from(commercePayments)
          .where(eq(commercePayments.orderId, loaded.order.id))
          .limit(1)
      )[0];
    if (!existingPayment || existingPayment.status !== "succeeded") {
      throw new ApiError(
        409,
        "payment_conflict",
        "支付事件冲突，未发放任何权益。",
      );
    }
    await tx
      .insert(commercePaymentEvents)
      .values({
        paymentId: existingPayment.id,
        provider: "mock",
        providerEventId: `mock-paid:${loaded.order.id}`,
        eventType: "payment.succeeded",
        payload: { orderId: loaded.order.id },
      })
      .onConflictDoNothing();
    await tx
      .update(commerceOrders)
      .set({
        status: "paid",
        paidAt: now,
        providerReference: existingPayment.providerPaymentId,
        updatedAt: now,
      })
      .where(
        and(
          eq(commerceOrders.id, loaded.order.id),
          eq(commerceOrders.status, "pending"),
        ),
      );
    if (loaded.product.kind !== "one_time" && expiry) {
      await tx
        .insert(commerceSubscriptions)
        .values({
          userId: input.userId,
          organizationId: loaded.order.organizationId,
          productId: loaded.product.id,
          orderId: loaded.order.id,
          status: "active",
          startsAt: now,
          currentPeriodEnd: expiry,
        })
        .onConflictDoNothing();
      if (definition.entitlementKey === "personal.pro") {
        const plusProducts = await tx
          .select({ id: commerceProducts.id })
          .from(commerceProducts)
          .where(eq(commerceProducts.entitlementKey, "personal.plus"));
        if (plusProducts.length) {
          await tx
            .update(commerceSubscriptions)
            .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
            .where(
              and(
                eq(commerceSubscriptions.userId, input.userId),
                eq(commerceSubscriptions.status, "active"),
                inArray(commerceSubscriptions.productId, plusProducts.map((item) => item.id)),
              ),
            );
        }
      }
    }
    const [grant] = await tx
      .insert(capabilityEntitlements)
      .values({
        userId: input.userId,
        key: loaded.item.entitlementKey,
        scopeType: loaded.order.organizationId ? "organization" : "user",
        scopeId: loaded.order.organizationId,
        quantity: definition.entitlementQuantity,
        source: "future_purchase",
        sourceId: loaded.order.id,
        grantKey: `order:${loaded.order.id}:${loaded.item.entitlementKey}`,
        reason: "Mock Payment 自动化测试权益",
        status: "active",
        startsAt: now,
        expiresAt: expiry,
      })
      .onConflictDoNothing()
      .returning();
    if (grant) {
      await tx.insert(capabilityEntitlementAuditLogs).values({
        entitlementId: grant.id,
        actorId: input.userId,
        action: "mock_payment_granted",
        reason: "Mock Payment 自动化测试权益",
        before: {},
        after: {
          key: grant.key,
          scopeType: grant.scopeType,
          scopeId: grant.scopeId,
          expiresAt: grant.expiresAt?.toISOString() ?? null,
        },
      });
    }
    if (definition.entitlementKey === "promotion.credit") {
      const [bucket] = await tx
        .insert(promotionCreditBuckets)
        .values({
          userId: input.userId,
          source: "purchase",
          sourceId: loaded.order.id,
          granted: definition.entitlementQuantity,
          available: definition.entitlementQuantity,
          expiresAt: null,
        })
        .onConflictDoNothing()
        .returning();
      if (bucket) {
        await tx.insert(promotionCreditEntries).values({
          bucketId: bucket.id,
          userId: input.userId,
          eventType: "grant",
          availableDelta: definition.entitlementQuantity,
          idempotencyKey: `credit-grant:${loaded.order.id}`,
          metadata: { productCode: definition.code },
        });
      }
    }
    await tx
      .insert(notifications)
      .values({
        recipientId: input.userId,
        category: "system",
        eventKey: `order-paid:${loaded.order.id}`,
        entityType: "order",
        entityId: loaded.order.id,
        title: "权益预览已开启",
        body: "这是本地权益体验记录，没有发生真实扣款，也不会改变身份认证或管理权限。",
      })
      .onConflictDoNothing();
  });
  return loadOrderView(input.orderId);
}

export async function listUserOrders(userId: string) {
  const rows = await getDatabase()
    .select({ id: commerceOrders.id })
    .from(commerceOrders)
    .where(eq(commerceOrders.userId, userId))
    .orderBy(desc(commerceOrders.createdAt))
    .limit(50);
  return Promise.all(rows.map((row) => loadOrderView(row.id)));
}

export async function getUserMembershipSubscriptions(
  userId: string,
): Promise<MembershipSubscriptionViewModel[]> {
  const rows = await getDatabase()
    .select({
      subscription: commerceSubscriptions,
      entitlementKey: commerceProducts.entitlementKey,
    })
    .from(commerceSubscriptions)
    .innerJoin(commerceProducts, eq(commerceProducts.id, commerceSubscriptions.productId))
    .where(
      and(
        eq(commerceSubscriptions.userId, userId),
        inArray(commerceProducts.entitlementKey, ["personal.plus", "personal.pro"]),
        inArray(commerceSubscriptions.status, ["active", "cancelled"]),
      ),
    )
    .orderBy(desc(commerceSubscriptions.currentPeriodEnd));
  return rows.map(({ subscription, entitlementKey }) => ({
    id: subscription.id,
    tier: entitlementKey === "personal.pro" ? "pro" : "plus",
    status: subscription.status === "active" ? "active" : "cancelled",
    renews: subscription.status === "active",
    currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
  }));
}

export async function cancelMembershipRenewal(input: {
  userId: string;
  subscriptionId: string;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  await db.transaction(async (tx) => {
    const [subscription] = await tx
      .select({
        id: commerceSubscriptions.id,
        status: commerceSubscriptions.status,
        currentPeriodEnd: commerceSubscriptions.currentPeriodEnd,
        entitlementKey: commerceProducts.entitlementKey,
      })
      .from(commerceSubscriptions)
      .innerJoin(commerceProducts, eq(commerceProducts.id, commerceSubscriptions.productId))
      .where(
        and(
          eq(commerceSubscriptions.id, input.subscriptionId),
          eq(commerceSubscriptions.userId, input.userId),
          inArray(commerceProducts.entitlementKey, ["personal.plus", "personal.pro"]),
        ),
      )
      .for("update")
      .limit(1);
    if (!subscription) throw new ApiError(404, "subscription_not_found", "会员订阅不存在。");
    const [duplicate] = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (duplicate || subscription.status === "cancelled") return;
    if (subscription.status !== "active") {
      throw new ApiError(409, "subscription_not_cancellable", "当前订阅无法取消自动续费。");
    }
    const now = new Date();
    await tx
      .update(commerceSubscriptions)
      .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
      .where(eq(commerceSubscriptions.id, subscription.id));
    await tx.insert(platformAuditLogs).values({
      actorId: input.userId,
      capability: "commerce.subscription",
      action: "membership.auto_renew_cancelled",
      scopeType: "global",
      scopeId: null,
      targetType: "subscription",
      targetId: subscription.id,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        entitlementKey: subscription.entitlementKey,
        currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
      },
    });
    await tx
      .insert(notifications)
      .values({
        recipientId: input.userId,
        category: "system",
        eventKey: `subscription-cancelled:${subscription.id}`,
        entityType: "subscription",
        entityId: subscription.id,
        title: "会员自动续费已取消",
        body: `当前权益可继续使用至 ${subscription.currentPeriodEnd.toLocaleDateString("zh-CN")}。`,
      })
      .onConflictDoNothing();
  });
  return getUserMembershipSubscriptions(input.userId);
}

export async function listAdminCommerce() {
  await syncCommerceCatalog();
  const db = getDatabase();
  const [products, orders, subscriptions] = await Promise.all([
    db
      .select()
      .from(commerceProducts)
      .orderBy(commerceProducts.code),
    db
      .select()
      .from(commerceOrders)
      .orderBy(desc(commerceOrders.createdAt))
      .limit(50),
    db
      .select()
      .from(commerceSubscriptions)
      .orderBy(desc(commerceSubscriptions.createdAt))
      .limit(50),
  ]);
  return {
    products: products.map((item) => ({
      code: item.code,
      name: item.name,
      kind: item.kind,
      active: item.active,
      requiresVerifiedOrganization: item.requiresVerifiedOrganization,
    })),
    orders: orders.map((item) => ({
      id: item.id,
      status: item.status,
      amountMinor: item.totalAmountMinor,
      currency: item.currency,
      provider: item.provider,
      createdAt: item.createdAt.toISOString(),
    })),
    subscriptions: subscriptions.map((item) => ({
      id: item.id,
      status: item.status,
      organizationId: item.organizationId,
      currentPeriodEnd: item.currentPeriodEnd.toISOString(),
    })),
    mode: {
      realPayment: await isPlatformFeatureEnabled("realPayment"),
      personalPremium: await isPlatformFeatureEnabled("personalPremium"),
      mockPaymentAvailable: isMockCommerceEnabled(),
    },
  };
}

export async function refundMockOrder(input: {
  orderId: string;
  actorId?: string;
  actorStaffId?: string;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  const [row] = await db
    .select({
      order: commerceOrders,
      payment: commercePayments,
      item: commerceOrderItems,
      subscriptionId: commerceSubscriptions.id,
    })
    .from(commerceOrders)
    .innerJoin(
      commercePayments,
      eq(commercePayments.orderId, commerceOrders.id),
    )
    .innerJoin(
      commerceOrderItems,
      eq(commerceOrderItems.orderId, commerceOrders.id),
    )
    .leftJoin(
      commerceSubscriptions,
      eq(commerceSubscriptions.orderId, commerceOrders.id),
    )
    .where(eq(commerceOrders.id, input.orderId))
    .limit(1);
  if (!row) throw new ApiError(404, "order_not_found", "订单不存在。");
  if (row.order.provider !== "mock") {
    throw new ApiError(
      409,
      "provider_refund_required",
      "真实支付必须由对应 Provider 完成退款。",
    );
  }
  if (row.order.status === "refunded") return loadOrderView(input.orderId);
  if (row.order.status !== "paid") {
    throw new ApiError(409, "order_not_refundable", "当前订单不能退款。");
  }
  const creditBuckets = await db
    .select()
    .from(promotionCreditBuckets)
    .where(
      and(
        eq(promotionCreditBuckets.userId, row.order.userId),
        or(
          eq(promotionCreditBuckets.sourceId, row.order.id),
          like(promotionCreditBuckets.sourceId, `order:${row.order.id}:%`),
          row.subscriptionId
            ? like(promotionCreditBuckets.sourceId, `${row.subscriptionId}:%`)
            : undefined,
        ),
      ),
    );
  if (creditBuckets.some((item) => item.reserved > 0 || item.consumed > 0)) {
    throw new ApiError(
      409,
      "promotion_credit_already_used",
      "该订单的推广额度已被使用或预占，请先结束推广并按实际使用量处理退款。",
    );
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    const [refund] = await tx
      .insert(commerceRefunds)
      .values({
        orderId: row.order.id,
        paymentId: row.payment.id,
        requestedBy: input.actorId ?? null,
        requestedByStaffId: input.actorStaffId ?? null,
        processedBy: input.actorId ?? null,
        processedByStaffId: input.actorStaffId ?? null,
        amountMinor: row.order.totalAmountMinor,
        status: "succeeded",
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        processedAt: now,
      })
      .onConflictDoNothing()
      .returning();
    if (!refund) return;
    await tx
      .update(commerceOrders)
      .set({ status: "refunded", refundedAt: now, updatedAt: now })
      .where(eq(commerceOrders.id, row.order.id));
    await tx
      .update(commercePayments)
      .set({ status: "refunded", updatedAt: now })
      .where(eq(commercePayments.id, row.payment.id));
    await tx
      .update(commerceSubscriptions)
      .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
      .where(eq(commerceSubscriptions.orderId, row.order.id));
    const grants = await tx
      .update(capabilityEntitlements)
      .set({
        status: "revoked",
        revokedAt: now,
        revokedReason: input.reason,
        updatedAt: now,
      })
      .where(
        and(
          eq(capabilityEntitlements.source, "future_purchase"),
          eq(capabilityEntitlements.sourceId, row.order.id),
          eq(capabilityEntitlements.status, "active"),
        ),
      )
      .returning();
    for (const grant of grants) {
      await tx.insert(capabilityEntitlementAuditLogs).values({
        entitlementId: grant.id,
        actorId: input.actorId,
        actorStaffId: input.actorStaffId,
        action: "refund_revoked",
        reason: input.reason,
        before: { status: "active" },
        after: { status: "revoked" },
      });
    }
    for (const bucket of creditBuckets) {
      if (bucket.available <= 0) continue;
      await tx
        .update(promotionCreditBuckets)
        .set({ available: 0, updatedAt: now })
        .where(eq(promotionCreditBuckets.id, bucket.id));
      await tx.insert(promotionCreditEntries).values({
        bucketId: bucket.id,
        userId: row.order.userId,
        eventType: "refund",
        availableDelta: -bucket.available,
        idempotencyKey: `credit-refund:${row.order.id}:${bucket.id}`,
        metadata: { reason: input.reason },
      });
    }
    await tx.insert(platformAuditLogs).values({
      actorId: input.actorId,
      actorStaffId: input.actorStaffId,
      capability: "order.refund",
      action: "commerce.order.refunded",
      scopeType: "global",
      targetType: "order",
      targetId: row.order.id,
      reason: input.reason,
      metadata: {
        amountMinor: row.order.totalAmountMinor,
        provider: row.order.provider,
      },
    });
    await tx
      .insert(notifications)
      .values({
        recipientId: row.order.userId,
        category: "system",
        eventKey: `order-refunded:${row.order.id}`,
        entityType: "order",
        entityId: row.order.id,
        title: "权益预览已结束",
        body: "对应的体验权益已撤销，没有发生真实资金流。",
      })
      .onConflictDoNothing();
  });
  return loadOrderView(input.orderId);
}
