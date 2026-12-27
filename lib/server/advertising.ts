import {
  and,
  count,
  desc,
  eq,
  gt,
  isNull,
  lt,
  or,
} from "drizzle-orm";

import {
  type AdPlacement,
  type SponsoredPlacementViewModel,
} from "@/lib/advertising";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  adCampaigns,
  adCreatives,
  adEvents,
  adPlacements,
  platformAuditLogs,
  promotionEvents,
  promotionOrders,
} from "@/lib/server/db/schema";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import { getMembershipForUser } from "@/lib/server/membership";
import {
  recordValidPromotionImpression,
  syncPromotionReviewInTransaction,
} from "@/lib/server/promotions";

const AD_STATUS_TRANSITIONS: Record<string, readonly string[]> = {
  draft: ["pending_review", "ended"],
  pending_review: ["approved", "rejected"],
  approved: ["active", "rejected"],
  active: ["paused", "ended"],
  paused: ["active", "ended"],
  ended: [],
  rejected: [],
};

export async function createDraftCampaign(input: {
  actorStaffId: string;
  name: string;
  title: string;
  body: string;
  placement: AdPlacement;
  budgetMinor: number;
  startsAt?: Date | null;
  endsAt?: Date | null;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const [campaign] = await tx
      .insert(adCampaigns)
      .values({
        createdByStaffId: input.actorStaffId,
        name: input.name,
        status: "draft",
        budgetMinor: input.budgetMinor,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
        targeting: { scope: "campus_general" },
      })
      .returning();
    const [creative] = await tx
      .insert(adCreatives)
      .values({
        campaignId: campaign.id,
        title: input.title,
        body: input.body,
        disclosureLabel: "推广",
        status: "draft",
      })
      .returning();
    const [placement] = await tx
      .insert(adPlacements)
      .values({
        campaignId: campaign.id,
        creativeId: creative.id,
        placement: input.placement,
        status: "draft",
        maxFrequencyPerDay: 2,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
      })
      .returning();
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "ad.manage",
      action: "ad.campaign.created",
      scopeType: "global",
      targetType: "ad_campaign",
      targetId: campaign.id,
      reason: "创建广告活动草稿",
      metadata: {
        placement: input.placement,
        budgetMinor: input.budgetMinor,
      },
    });
    return { campaign, creative, placement };
  });
}

export async function updateCampaignStatus(input: {
  actorStaffId: string;
  campaignId: string;
  status: "pending_review" | "approved" | "active" | "paused" | "ended" | "rejected";
  reason: string;
}) {
  const db = getDatabase();
  if (
    input.status === "active" &&
    !(await isPlatformFeatureEnabled("ads"))
  ) {
    throw new ApiError(
      409,
      "ads_feature_disabled",
      "广告功能尚未开启，活动只能保留为已审核或暂停状态。",
    );
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(adCampaigns)
      .where(eq(adCampaigns.id, input.campaignId))
      .for("update")
      .limit(1);
    if (!current) {
      throw new ApiError(404, "ad_campaign_not_found", "推广活动不存在。");
    }
    if (!(AD_STATUS_TRANSITIONS[current.status] ?? []).includes(input.status)) {
      throw new ApiError(
        409,
        "invalid_ad_status_transition",
        `不能从 ${current.status} 直接变更为 ${input.status}。`,
      );
    }
    await tx
      .update(adCampaigns)
      .set({
        status: input.status,
        reviewNote: input.reason,
        updatedAt: now,
      })
      .where(eq(adCampaigns.id, input.campaignId));
    if (["approved", "active", "rejected"].includes(input.status)) {
      await tx
        .update(adCreatives)
        .set({
          status: input.status === "rejected" ? "rejected" : "approved",
          reviewNote: input.reason,
          updatedAt: now,
        })
        .where(eq(adCreatives.campaignId, input.campaignId));
    }
    await tx
      .update(adPlacements)
      .set({
        status:
          input.status === "active"
            ? "active"
            : input.status === "ended"
              ? "ended"
              : input.status === "paused"
                ? "paused"
                : "draft",
        updatedAt: now,
      })
      .where(eq(adPlacements.campaignId, input.campaignId));
    if (["approved", "active", "paused", "ended", "rejected"].includes(input.status)) {
      await syncPromotionReviewInTransaction(tx, {
        actorStaffId: input.actorStaffId,
        campaignId: input.campaignId,
        status: input.status as "approved" | "active" | "paused" | "ended" | "rejected",
        reason: input.reason,
      });
    }
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability:
        input.status === "approved" || input.status === "rejected"
          ? "ad.review"
          : "ad.manage",
      action: "ad.campaign.status_updated",
      scopeType: "global",
      targetType: "ad_campaign",
      targetId: input.campaignId,
      reason: input.reason,
      metadata: { before: current.status, after: input.status },
    });
  });
}

export async function listAdminAdvertising() {
  const db = getDatabase();
  const rows = await db
    .select({
      campaign: adCampaigns,
      creative: adCreatives,
      placement: adPlacements,
      promotion: promotionOrders,
    })
    .from(adCampaigns)
    .innerJoin(adCreatives, eq(adCreatives.campaignId, adCampaigns.id))
    .innerJoin(adPlacements, eq(adPlacements.campaignId, adCampaigns.id))
    .leftJoin(promotionOrders, eq(promotionOrders.campaignId, adCampaigns.id))
    .orderBy(desc(adCampaigns.createdAt))
    .limit(50);
  const campaigns = rows.map((row) => row.campaign);
  const metrics = campaigns.length
    ? await db
        .select({
          campaignId: adPlacements.campaignId,
          eventType: adEvents.eventType,
          total: count(),
        })
        .from(adEvents)
        .innerJoin(
          adPlacements,
          eq(adPlacements.id, adEvents.placementId),
        )
        .groupBy(adPlacements.campaignId, adEvents.eventType)
    : [];
  const metricMap = new Map<string, Record<string, number>>();
  for (const item of metrics) {
    metricMap.set(item.campaignId, {
      ...(metricMap.get(item.campaignId) ?? {}),
      [item.eventType]: Number(item.total),
    });
  }
  return {
    enabled: await isPlatformFeatureEnabled("ads"),
    paidPromotionEnabled: await isPlatformFeatureEnabled("paidPromotion"),
    selfServeEnabled: await isPlatformFeatureEnabled("selfServeAds"),
    items: rows.map(({ campaign, creative, placement, promotion }) => ({
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      budgetMinor: campaign.budgetMinor,
      spentMinor: campaign.spentMinor,
      startsAt: campaign.startsAt?.toISOString() ?? null,
      endsAt: campaign.endsAt?.toISOString() ?? null,
      metrics: metricMap.get(campaign.id) ?? {},
      createdAt: campaign.createdAt.toISOString(),
      placement: placement.placement,
      title: creative.title,
      body: creative.body,
      disclosureLabel: creative.disclosureLabel,
      reviewNote: campaign.reviewNote,
      source: promotion ? "post_promotion" : "legacy_campaign",
      promotion: promotion
        ? {
            orderId: promotion.id,
            requestedImpressions: promotion.requestedImpressions,
            deliveredImpressions: promotion.deliveredImpressions,
            reservedImpressions: promotion.reservedImpressions,
          }
        : null,
    })),
  };
}

export async function listSponsoredPlacements(
  placement: AdPlacement,
  viewerId: string,
  now = new Date(),
): Promise<SponsoredPlacementViewModel[]> {
  if (!(await isPlatformFeatureEnabled("ads"))) return [];
  const membership = await getMembershipForUser(viewerId, now);
  const rows = await getDatabase()
    .select({
      placement: adPlacements,
      creative: adCreatives,
      campaign: adCampaigns,
    })
    .from(adPlacements)
    .innerJoin(adCreatives, eq(adCreatives.id, adPlacements.creativeId))
    .innerJoin(adCampaigns, eq(adCampaigns.id, adPlacements.campaignId))
    .innerJoin(promotionOrders, eq(promotionOrders.campaignId, adCampaigns.id))
    .where(
      and(
        eq(adPlacements.placement, placement),
        eq(adPlacements.status, "active"),
        eq(adCreatives.status, "approved"),
        eq(adCampaigns.status, "active"),
        eq(promotionOrders.status, "active"),
        or(isNull(adPlacements.startsAt), lt(adPlacements.startsAt, now)),
        or(isNull(adPlacements.endsAt), gt(adPlacements.endsAt, now)),
      ),
    )
    .orderBy(adCampaigns.createdAt)
    .limit(5);
  if (!rows.length) return [];
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1_000);
  const [recent, dailyEligible] = await Promise.all([
    getDatabase()
      .select({
        placementId: adEvents.placementId,
        eventType: adEvents.eventType,
        total: count(),
      })
      .from(adEvents)
      .where(
        and(
          eq(adEvents.viewerId, viewerId),
          gt(adEvents.occurredAt, since),
        ),
      )
      .groupBy(adEvents.placementId, adEvents.eventType),
    getDatabase()
      .select({ total: count() })
      .from(promotionEvents)
      .where(
        and(
          eq(promotionEvents.viewerId, viewerId),
          eq(promotionEvents.eventType, "impression"),
          eq(promotionEvents.eligible, true),
          gt(promotionEvents.createdAt, since),
        ),
      ),
  ]);
  if (
    Number(dailyEligible[0]?.total ?? 0) >=
    membership.limits.sitePromotionDailyLimit
  ) return [];
  const impressions = new Map(
    recent
      .filter((item) => item.eventType === "impression")
      .map((item) => [item.placementId, Number(item.total)]),
  );
  const hidden = new Set(
    recent
      .filter((item) => item.eventType === "hide" || item.eventType === "report")
      .map((item) => item.placementId),
  );
  return rows
    .filter(({ placement: item }) => {
      if (hidden.has(item.id)) return false;
      return (impressions.get(item.id) ?? 0) < item.maxFrequencyPerDay;
    })
    .slice(0, 1)
    .map(({ placement: item, creative, campaign }) => ({
    placementType: "SPONSORED",
    placementId: item.id,
    creativeId: creative.id,
    campaignId: campaign.id,
    placement: item.placement,
    label: creative.disclosureLabel === "赞助" ? "赞助" : "推广",
    title: creative.title,
    body: creative.body,
    postId: creative.postId,
    reason: "你正在浏览校园内容，且该帖子选择了校园范围推广",
  }));
}

export async function recordAdEvent(input: {
  viewerId: string | null;
  placementId: string;
  creativeId: string;
  eventType: "impression" | "click" | "hide" | "report";
  eventKey: string;
  visibleRatio?: number;
  visibleMs?: number;
}) {
  if (!(await isPlatformFeatureEnabled("ads"))) {
    throw new ApiError(
      409,
      "ads_feature_disabled",
      "广告功能尚未开启，未记录展示或点击。",
    );
  }
  const [loaded] = await getDatabase()
    .select({ placement: adPlacements, promotionOrderId: promotionOrders.id })
    .from(adPlacements)
    .leftJoin(
      promotionOrders,
      eq(promotionOrders.campaignId, adPlacements.campaignId),
    )
    .where(
      and(
        eq(adPlacements.id, input.placementId),
        eq(adPlacements.creativeId, input.creativeId),
        eq(adPlacements.status, "active"),
      ),
    )
    .limit(1);
  if (!loaded) {
    throw new ApiError(404, "ad_placement_not_found", "推广位置不存在。");
  }
  const promotionResult =
    input.eventType === "impression" && loaded.promotionOrderId && input.viewerId
      ? await recordValidPromotionImpression({
          promotionOrderId: loaded.promotionOrderId,
          viewerId: input.viewerId,
          eventKey: input.eventKey,
          visibleRatio: input.visibleRatio ?? 0,
          visibleMs: input.visibleMs ?? 0,
        })
      : null;
  await getDatabase()
    .insert(adEvents)
    .values({
      viewerId: input.viewerId,
      placementId: input.placementId,
      creativeId: input.creativeId,
      eventType: input.eventType,
      eventKey: input.eventKey,
      metadata: {
        privacy: "no_private_message_targeting",
        promotionCounted: promotionResult?.counted ?? false,
        promotionReason: promotionResult?.reason ?? "not_site_promotion",
        visibleRatio: input.visibleRatio ?? 0,
        visibleMs: input.visibleMs ?? 0,
      },
    })
    .onConflictDoNothing();
  return promotionResult ?? { counted: false, reason: "not_site_promotion" };
}
