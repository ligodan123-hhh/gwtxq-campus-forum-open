import { and, eq, sql } from "drizzle-orm";

import {
  PLATFORM_FEATURE_DEFINITIONS,
  defaultFeatureRolloutStatus,
  featureDefinition,
  type PlatformFeatureFlagViewModel,
  type PlatformFeatureKey,
  type PlatformFeatureRolloutStatus,
} from "@/lib/platform-features";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  platformAuditLogs,
  platformFeatureFlags,
} from "@/lib/server/db/schema";
import { getPromotionLaunchReadiness } from "@/lib/server/promotion-readiness";

export function isBadgeV2Enabled() {
  return process.env.BADGE_V2_ENABLED !== "false";
}

export function isRecommendationV2Enabled() {
  return process.env.RECOMMEND_FEED_V2_ENABLED !== "false";
}

export async function syncPlatformFeatureFlags() {
  await getDatabase()
    .insert(platformFeatureFlags)
    .values(
      PLATFORM_FEATURE_DEFINITIONS.map((definition) => ({
        key: definition.key,
        enabled: definition.defaultEnabled,
        rolloutStatus: defaultFeatureRolloutStatus(definition),
        description: definition.description,
        riskLevel: definition.riskLevel,
      })),
    )
    .onConflictDoUpdate({
      target: platformFeatureFlags.key,
      set: {
        description: sql`excluded.description`,
        riskLevel: sql`excluded.risk_level`,
      },
    });
}

export async function listPlatformFeatureFlags(): Promise<
  PlatformFeatureFlagViewModel[]
> {
  await syncPlatformFeatureFlags();
  const rows = await getDatabase().select().from(platformFeatureFlags);
  const byKey = new Map(rows.map((row) => [row.key, row]));
  return PLATFORM_FEATURE_DEFINITIONS.map((definition) => {
    const row = byKey.get(definition.key);
    return {
      ...definition,
      rolloutStatus:
        row?.rolloutStatus ?? defaultFeatureRolloutStatus(definition),
      enabled:
        (row?.rolloutStatus ?? defaultFeatureRolloutStatus(definition)) !==
        "OFF",
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedBy: row?.updatedByStaffId ?? row?.updatedBy ?? null,
      lastReason: row?.lastReason ?? "",
    };
  });
}

export async function isPlatformFeatureEnabled(key: PlatformFeatureKey) {
  const [row] = await getDatabase()
    .select({ rolloutStatus: platformFeatureFlags.rolloutStatus })
    .from(platformFeatureFlags)
    .where(eq(platformFeatureFlags.key, key))
    .limit(1);
  return (
    row?.rolloutStatus ??
    defaultFeatureRolloutStatus(featureDefinition(key))
  ) !== "OFF";
}

export async function getPlatformFeatureRolloutStatus(
  key: PlatformFeatureKey,
): Promise<PlatformFeatureRolloutStatus> {
  const [row] = await getDatabase()
    .select({ rolloutStatus: platformFeatureFlags.rolloutStatus })
    .from(platformFeatureFlags)
    .where(eq(platformFeatureFlags.key, key))
    .limit(1);
  return (
    row?.rolloutStatus ?? defaultFeatureRolloutStatus(featureDefinition(key))
  );
}

let rolloutsCache: { at: number; value: Record<PlatformFeatureKey, PlatformFeatureRolloutStatus> } | undefined;
const ROLLOUTS_TTL_MS = 5_000;
export function invalidateFeatureRolloutsCache() {
  rolloutsCache = undefined;
}
export async function getPlatformFeatureRollouts(): Promise<
  Record<PlatformFeatureKey, PlatformFeatureRolloutStatus>
> {
  if (rolloutsCache && Date.now() - rolloutsCache.at < ROLLOUTS_TTL_MS) {
    return { ...rolloutsCache.value };
  }
  const rows = await getDatabase()
    .select({
      key: platformFeatureFlags.key,
      rolloutStatus: platformFeatureFlags.rolloutStatus,
    })
    .from(platformFeatureFlags);
  const byKey = new Map(rows.map((row) => [row.key, row.rolloutStatus]));
  const value = Object.fromEntries(
    PLATFORM_FEATURE_DEFINITIONS.map((definition) => [
      definition.key,
      byKey.get(definition.key) ?? defaultFeatureRolloutStatus(definition),
    ]),
  ) as Record<PlatformFeatureKey, PlatformFeatureRolloutStatus>;
  rolloutsCache = { at: Date.now(), value };
  return { ...value };
}

export async function isPlatformFeaturePublic(key: PlatformFeatureKey) {
  return (await getPlatformFeatureRolloutStatus(key)) === "PUBLIC";
}

export async function setPlatformFeatureFlag(input: {
  key: PlatformFeatureKey;
  rolloutStatus: PlatformFeatureRolloutStatus;
  actorStaffId: string;
  reason: string;
  idempotencyKey: string;
}) {
  await syncPlatformFeatureFlags();
  if (
    input.rolloutStatus !== "OFF" &&
    input.key === "realPayment" &&
    process.env.PAYMENT_PROVIDER_READY !== "true"
  ) {
    throw new ApiError(
      409,
      "payment_provider_not_ready",
      "尚未配置并验证真实支付 Provider，不能开启真实支付。",
    );
  }
  if (
    input.rolloutStatus !== "OFF" &&
    input.key === "externalNotifications" &&
    process.env.EXTERNAL_NOTIFICATION_PROVIDER_READY !== "true"
  ) {
    throw new ApiError(
      409,
      "notification_provider_not_ready",
      "尚未配置外部通知 Provider，不能开启外部通知。",
    );
  }
  if (input.rolloutStatus !== "OFF" && input.key === "selfServeAds") {
    throw new ApiError(
      409,
      "self_serve_ads_not_launched",
      "首发阶段只允许推广已有帖子，不开放任意素材自助广告。",
    );
  }
  if (
    input.rolloutStatus !== "OFF" &&
    (input.key === "ads" || input.key === "paidPromotion")
  ) {
    const readiness = await getPromotionLaunchReadiness();
    if (!readiness.ready) {
      const missing = readiness.checks
        .filter((check) => !check.ready)
        .map((check) => check.label)
        .join("；");
      throw new ApiError(
        409,
        "promotion_launch_not_ready",
        `推广上线门禁尚未通过：${missing}。`,
      );
    }
    if (input.key === "paidPromotion") {
      const flags = await listPlatformFeatureFlags();
      if (
        !flags.find((item) => item.key === "ads")?.enabled ||
        !flags.find((item) => item.key === "realPayment")?.enabled
      ) {
        throw new ApiError(
          409,
          "promotion_dependencies_not_ready",
          "开启推广购买前，必须先开启广告展示与真实支付。",
        );
      }
    }
  }
  const now = new Date();
  const db = getDatabase();
  await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(platformFeatureFlags)
      .where(eq(platformFeatureFlags.key, input.key))
      .for("update")
      .limit(1);
    if (!current) throw new Error("Feature flag definition is missing.");
    const [existing] = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(
        and(
          eq(platformAuditLogs.idempotencyKey, input.idempotencyKey),
          eq(platformAuditLogs.actorStaffId, input.actorStaffId),
        ),
      )
      .limit(1);
    if (existing) return;
    await tx
      .update(platformFeatureFlags)
      .set({
        enabled: input.rolloutStatus !== "OFF",
        rolloutStatus: input.rolloutStatus,
        updatedBy: null,
        updatedByStaffId: input.actorStaffId,
        lastReason: input.reason,
        updatedAt: now,
      })
      .where(eq(platformFeatureFlags.key, input.key));
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "feature.configure",
      action: "feature_flag.updated",
      scopeType: "global",
      targetType: "feature_flag",
      targetId: input.key,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        before: current.rolloutStatus,
        after: input.rolloutStatus,
        riskLevel: current.riskLevel,
        featureLabel: featureDefinition(input.key).label,
      },
    });
  });
  invalidateFeatureRolloutsCache();
  return listPlatformFeatureFlags();
}
