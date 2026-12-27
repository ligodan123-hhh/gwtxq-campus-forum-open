import { and, eq, inArray, sql } from "drizzle-orm";

import type { DatabaseTransaction } from "@/lib/server/db/client";
import {
  moderationAuditLogs,
  moderationCases,
} from "@/lib/server/db/schema";

export type AutomatedReviewRisk = {
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  riskScore: number;
  reasonCodes: string[];
  ruleVersion: number;
  visibility: "public" | "limited" | "held" | "removed";
};

/**
 * 先发后审（Owner 2026-11-16 决定）：普通内容发布后立刻可见，命中 REVIEW 规则时
 * 只把案件送进后台队列，不拦截发布、不改可见性。只有 BLOCK 级（HIGH）会在写库前 422，
 * 因此这里的 HIGH 分支只是防御性兜底，正常不会走到。
 */
export function auditStatusForRisk(
  riskLevel: AutomatedReviewRisk["riskLevel"],
): "approved" | "pending" {
  return riskLevel === "HIGH" ? "pending" : "approved";
}

export function moderationVisibilityForRisk(
  riskLevel: AutomatedReviewRisk["riskLevel"],
): "public" | "limited" | "held" {
  return riskLevel === "HIGH" ? "held" : "public";
}

/**
 * MEDIUM 风险内容先发后审：照常公开，同时进入后台审核队列由人工复核。
 * 队列按 (target_type, target_id) 的活动案件去重，重复提交不会产生案件风暴。
 * 资料/圈子/私信这类对象同样只入队、不改其线上可见性。
 */
export async function enqueueAutomatedReviewCase(
  tx: DatabaseTransaction,
  input: {
    targetType: "post" | "comment" | "user" | "circle" | "message";
    targetId: string;
    ownerId: string;
    title: string;
    risk: AutomatedReviewRisk;
  },
): Promise<string | null> {
  const [existing] = await tx
    .select({ id: moderationCases.id })
    .from(moderationCases)
    .where(
      and(
        eq(moderationCases.targetType, input.targetType),
        eq(moderationCases.targetId, input.targetId),
        inArray(moderationCases.status, ["open", "in_review"]),
      ),
    )
    .limit(1);
  if (existing) return existing.id;

  const [created] = await tx
    .insert(moderationCases)
    .values({
      source: "staff_review",
      targetType: input.targetType,
      targetId: input.targetId,
      targetOwnerId: input.ownerId,
      targetTitle: input.title.slice(0, 160),
      status: "open",
      snapshot: {
        automated: true,
        postReview: true,
        riskLevel: input.risk.riskLevel,
        riskScore: input.risk.riskScore,
        reasonCodes: input.risk.reasonCodes,
        ruleVersion: input.risk.ruleVersion,
        visibility: input.risk.visibility,
        title: input.title.slice(0, 160),
      },
    })
    .onConflictDoNothing()
    .returning({ id: moderationCases.id });
  const caseId = created?.id;
  if (!caseId) return null;
  await tx.insert(moderationAuditLogs).values({
    caseId,
    eventType: "automated_case_created",
    entityType: "moderation_case",
    entityId: caseId,
    detail: {
      riskLevel: input.risk.riskLevel,
      riskScore: input.risk.riskScore,
      reasonCodes: input.risk.reasonCodes,
      ruleVersion: input.risk.ruleVersion,
    },
  });
  return caseId;
}

/**
 * 内容被作者或管理员删除后，后台队列里指向它的未结案件不能继续挂着。
 * 否则监控会把「已经不存在的帖子/评论」当成待审积压，越积越久并持续告警
 * （2026-11-21 的告警就是一条指向已删除帖子的历史案件造成的）。
 *
 * 结案理由固定为 target_removed：不是「没有问题」，而是「对象已经不在了」。
 * 记录审计日志，方便事后追溯是谁把它自动结掉的。
 */
export async function resolveCasesForRemovedTarget(
  tx: DatabaseTransaction,
  input: {
    targetType: "post" | "comment";
    targetIds: string[];
    at: Date;
    reason?: string;
  },
): Promise<number> {
  const targetIds = [...new Set(input.targetIds.filter((value) => Boolean(value)))];
  if (!targetIds.length) return 0;
  const detail = {
    autoResolved: "target_removed",
    autoResolvedAt: input.at.toISOString(),
    reason: input.reason ?? "目标内容已被删除，案件自动结案",
  };
  // 分批绑定参数：删除带数万条评论的帖子时，单次 inArray 会超过
  // PostgreSQL 65535 个绑定参数上限（v63 回归门禁）。
  const resolved: { id: string }[] = [];
  for (let offset = 0; offset < targetIds.length; offset += 1000) {
    const batch = await tx
      .update(moderationCases)
      .set({
        status: "no_violation",
        resolvedAt: input.at,
        updatedAt: input.at,
        version: sql`${moderationCases.version} + 1`,
        snapshot: sql`${moderationCases.snapshot} || ${JSON.stringify(detail)}::jsonb`,
      })
      .where(
        and(
          eq(moderationCases.targetType, input.targetType),
          inArray(moderationCases.targetId, targetIds.slice(offset, offset + 1000)),
          inArray(moderationCases.status, ["open", "in_review"]),
        ),
      )
      .returning({ id: moderationCases.id });
    resolved.push(...batch);
  }
  if (!resolved.length) return 0;
  for (let offset = 0; offset < resolved.length; offset += 500) {
    await tx.insert(moderationAuditLogs).values(
      resolved.slice(offset, offset + 500).map((row) => ({
        caseId: row.id,
        eventType: "target_removed_auto_resolved",
        entityType: "moderation_case",
        entityId: row.id,
        detail,
      })),
    );
  }
  return resolved.length;
}