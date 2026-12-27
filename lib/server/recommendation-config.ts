import { desc, eq, max } from "drizzle-orm";

import {
  DEFAULT_RECOMMENDATION_PARAMETERS,
  DEFAULT_RECOMMENDATION_WEIGHTS,
  RECOMMENDATION_ALGORITHM_VERSION,
  parseRecommendationConfiguration,
  type RecommendationParameters,
  type RecommendationWeights,
} from "@/lib/recommendation-config";
import { ApiError } from "@/lib/server/api-response";
import {
  getDatabase,
  withDatabaseReadRetry,
} from "@/lib/server/db/client";
import {
  platformAuditLogs,
  recommendationConfigurations,
} from "@/lib/server/db/schema";

export type RecommendationConfigurationViewModel = {
  id: string | null;
  version: number;
  algorithmVersion: string;
  status: "active" | "archived";
  weights: RecommendationWeights;
  parameters: RecommendationParameters;
  reason: string;
  createdAt: string | null;
};

function toViewModel(
  row: typeof recommendationConfigurations.$inferSelect,
): RecommendationConfigurationViewModel {
  const parsed = parseRecommendationConfiguration({
    weights: row.weights,
    parameters: row.parameters,
  });
  return {
    id: row.id,
    version: row.version,
    algorithmVersion: row.algorithmVersion,
    status: row.status,
    ...parsed,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getActiveRecommendationConfiguration(): Promise<RecommendationConfigurationViewModel> {
  const [row] = await withDatabaseReadRetry(() =>
    getDatabase()
      .select()
      .from(recommendationConfigurations)
      .where(eq(recommendationConfigurations.status, "active"))
      .orderBy(desc(recommendationConfigurations.version))
      .limit(1),
  );
  return row
    ? toViewModel(row)
    : {
        id: null,
        version: 1,
        algorithmVersion: RECOMMENDATION_ALGORITHM_VERSION,
        status: "active",
        weights: DEFAULT_RECOMMENDATION_WEIGHTS,
        parameters: DEFAULT_RECOMMENDATION_PARAMETERS,
        reason: "代码内置 Public Beta 默认配置",
        createdAt: null,
      };
}

export async function listRecommendationConfigurations(limit = 10) {
  const rows = await getDatabase()
    .select()
    .from(recommendationConfigurations)
    .orderBy(desc(recommendationConfigurations.version))
    .limit(Math.min(Math.max(limit, 1), 30));
  return rows.map(toViewModel);
}

export async function saveRecommendationConfiguration(input: {
  mode: "update" | "restore_default" | "rollback";
  weights?: Record<string, number>;
  parameters?: Record<string, number>;
  rollbackVersion?: number;
  reason: string;
  actorStaffId: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const [existingAudit] = await tx
      .select({ targetId: platformAuditLogs.targetId })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existingAudit) {
      const [existing] = await tx
        .select()
        .from(recommendationConfigurations)
        .where(eq(recommendationConfigurations.id, existingAudit.targetId))
        .limit(1);
      if (existing) return toViewModel(existing);
    }
    const [current] = await tx
      .select()
      .from(recommendationConfigurations)
      .where(eq(recommendationConfigurations.status, "active"))
      .orderBy(desc(recommendationConfigurations.version))
      .limit(1);
    let next = parseRecommendationConfiguration({
      weights: input.weights ?? current?.weights,
      parameters: input.parameters ?? current?.parameters,
    });
    if (input.mode === "restore_default") {
      next = {
        weights: DEFAULT_RECOMMENDATION_WEIGHTS,
        parameters: DEFAULT_RECOMMENDATION_PARAMETERS,
      };
    } else if (input.mode === "rollback") {
      if (!input.rollbackVersion)
        throw new ApiError(400, "rollback_version_required", "请选择要恢复的历史版本。");
      const [rollback] = await tx
        .select()
        .from(recommendationConfigurations)
        .where(eq(recommendationConfigurations.version, input.rollbackVersion))
        .limit(1);
      if (!rollback)
        throw new ApiError(404, "configuration_not_found", "推荐配置历史版本不存在。");
      next = parseRecommendationConfiguration({
        weights: rollback.weights,
        parameters: rollback.parameters,
      });
    }
    const [versionRow] = await tx
      .select({ value: max(recommendationConfigurations.version) })
      .from(recommendationConfigurations);
    const nextVersion = Number(versionRow?.value ?? 0) + 1;
    if (current) {
      await tx
        .update(recommendationConfigurations)
        .set({ status: "archived" })
        .where(eq(recommendationConfigurations.id, current.id));
    }
    const [created] = await tx
      .insert(recommendationConfigurations)
      .values({
        version: nextVersion,
        algorithmVersion: RECOMMENDATION_ALGORITHM_VERSION,
        status: "active",
        weights: next.weights,
        parameters: next.parameters,
        reason: input.reason,
        createdByStaffId: input.actorStaffId,
      })
      .returning();
    if (!created)
      throw new ApiError(409, "configuration_conflict", "推荐配置保存冲突，请刷新后重试。");
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "feature.configure",
      action: `recommendation_${input.mode}`,
      targetType: "recommendation_configuration",
      targetId: created.id,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        beforeVersion: current?.version ?? 0,
        afterVersion: created.version,
        beforeJson: JSON.stringify({
          weights: current?.weights ?? DEFAULT_RECOMMENDATION_WEIGHTS,
          parameters: current?.parameters ?? DEFAULT_RECOMMENDATION_PARAMETERS,
        }),
        afterJson: JSON.stringify(next),
      },
    });
    return toViewModel(created);
  });
}
