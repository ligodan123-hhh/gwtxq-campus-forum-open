import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { SAFE_SEARCH_ACTIONS } from "@/lib/search-actions";
import { SEARCH_ALGORITHM_VERSION } from "@/lib/search-ranking";
import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  platformAuditLogs,
  searchOperationRules,
  searchQueryAggregates,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const ruleSchema = z.object({
  kind: z.enum(["synonym", "action"]),
  key: z.string().trim().regex(/^(?:synonym|action):[a-z0-9-]{2,60}$/),
  canonicalTarget: z.string().trim().min(2).max(80),
  aliases: z.array(z.string().trim().min(1).max(40)).max(20),
  keywords: z.array(z.string().trim().min(1).max(40)).max(20),
  boost: z.number().int().min(-20).max(20),
  enabled: z.boolean(),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("feature.configure");
    const db = getDatabase();
    const [rules, analytics] = await Promise.all([
      db
        .select()
        .from(searchOperationRules)
        .orderBy(searchOperationRules.kind, searchOperationRules.key),
      db
        .select({
          displayQuery: searchQueryAggregates.displayQuery,
          queryCount: sql<number>`sum(${searchQueryAggregates.queryCount})::int`,
          resultCount: sql<number>`sum(${searchQueryAggregates.resultCount})::int`,
          noResultCount: sql<number>`sum(${searchQueryAggregates.noResultCount})::int`,
          actionHitCount: sql<number>`sum(${searchQueryAggregates.actionHitCount})::int`,
          topResultType: sql<string>`max(${searchQueryAggregates.topResultType})`,
          lastSeenAt: sql<Date>`max(${searchQueryAggregates.bucketStart})`,
        })
        .from(searchQueryAggregates)
        .groupBy(searchQueryAggregates.displayQuery)
        .orderBy(desc(sql`sum(${searchQueryAggregates.queryCount})`))
        .limit(100),
    ]);
    const overrideByKey = new Map(rules.map((rule) => [rule.key, rule]));
    return {
      algorithmVersion: SEARCH_ALGORITHM_VERSION,
      retentionDays: 30,
      actions: SAFE_SEARCH_ACTIONS.map((action) => {
        const override = overrideByKey.get(`action:${action.key}`);
        return {
          key: `action:${action.key}`,
          title: action.title,
          route: action.route,
          requiredCapability: action.requiredCapability ?? null,
          aliases: override?.aliases ?? action.aliases,
          keywords: override?.keywords ?? action.keywords,
          boost: override?.boost ?? 0,
          enabled: override?.enabled ?? true,
          version: override?.version ?? 0,
        };
      }),
      synonyms: rules.filter((rule) => rule.kind === "synonym"),
      analytics: analytics.map((item) => ({
        ...item,
        queryCount: Number(item.queryCount),
        resultCount: Number(item.resultCount),
        noResultCount: Number(item.noResultCount),
        actionHitCount: Number(item.actionHitCount),
        lastSeenAt:
          item.lastSeenAt instanceof Date
            ? item.lastSeenAt.toISOString()
            : new Date(String(item.lastSeenAt)).toISOString(),
      })),
    };
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requirePlatformCapability("feature.configure");
    const input = ruleSchema.parse(await request.json());
    if (!input.key.startsWith(`${input.kind}:`)) {
      throw new ApiError(400, "search_rule_kind_mismatch", "规则类型与稳定键不一致。");
    }
    const action =
      input.kind === "action"
        ? SAFE_SEARCH_ACTIONS.find(
            (candidate) => `action:${candidate.key}` === input.key,
          )
        : null;
    if (input.kind === "action" && !action) {
      throw new ApiError(
        400,
        "unsafe_action_key",
        "功能直达必须来自代码安全白名单，不能新增任意路由。",
      );
    }
    const db = getDatabase();
    return db.transaction(async (tx) => {
      const [existingAudit] = await tx
        .select({ targetId: platformAuditLogs.targetId })
        .from(platformAuditLogs)
        .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (existingAudit) {
        const [current] = await tx
          .select()
          .from(searchOperationRules)
          .where(eq(searchOperationRules.key, existingAudit.targetId))
          .limit(1);
        if (current) return current;
      }
      const [before] = await tx
        .select()
        .from(searchOperationRules)
        .where(eq(searchOperationRules.key, input.key))
        .limit(1);
      const canonicalTarget = action?.title ?? input.canonicalTarget;
      const [updated] = await tx
        .insert(searchOperationRules)
        .values({
          key: input.key,
          kind: input.kind,
          canonicalTarget,
          aliases: input.aliases,
          keywords: input.keywords,
          boost: input.boost,
          enabled: input.enabled,
          version: (before?.version ?? 0) + 1,
          lastReason: input.reason,
          updatedByStaffId: actor.staffAccount.id,
        })
        .onConflictDoUpdate({
          target: searchOperationRules.key,
          set: {
            canonicalTarget,
            aliases: input.aliases,
            keywords: input.keywords,
            boost: input.boost,
            enabled: input.enabled,
            version: (before?.version ?? 0) + 1,
            lastReason: input.reason,
            updatedByStaffId: actor.staffAccount.id,
            updatedAt: new Date(),
          },
        })
        .returning();
      if (!updated)
        throw new ApiError(409, "search_rule_conflict", "搜索规则保存冲突，请刷新后重试。");
      await tx.insert(platformAuditLogs).values({
        actorStaffId: actor.staffAccount.id,
        capability: "feature.configure",
        action: "search_rule_update",
        targetType: "search_operation_rule",
        targetId: updated.key,
        idempotencyKey: input.idempotencyKey,
        reason: input.reason,
        metadata: {
          beforeJson: JSON.stringify(before ?? null),
          afterJson: JSON.stringify(updated),
        },
      });
      return updated;
    });
  });
}
