import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  CONTENT_RISK_ALGORITHM_VERSION,
  CONTENT_RISK_SCOPES,
  DEFAULT_CONTENT_SAFETY_RULES,
  matchContentSafetyRules,
  mergeContentSafetyRules,
  validateContentSafetyPattern,
} from "@/lib/content-risk";
import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  contentSafetyRules,
  platformAuditLogs,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { loadContentSafetyRules } from "@/lib/server/content-risk";

const ruleSchema = z.object({
  key: z.string().trim().regex(/^[a-z0-9-]{3,60}$/),
  literal: z.string().trim().min(2).max(80),
  matchMode: z.enum(["literal", "regex"]).default("literal"),
  severity: z.enum(["low", "medium", "high"]).default("medium"),
  allowlist: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  scopes: z.array(z.enum(CONTENT_RISK_SCOPES)).min(1).default(["post", "comment"]),
  category: z.string().trim().regex(/^[a-z0-9_]{2,50}$/),
  effect: z.enum(["SIGNAL", "REVIEW", "BLOCK"]),
  reasonCode: z.string().trim().regex(/^[A-Z0-9_]{3,80}$/),
  notes: z.string().trim().max(500),
  enabled: z.boolean(),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
}).refine(
  (value) => validateContentSafetyPattern(value.literal, value.matchMode),
  { message: "匹配表达式不安全或格式无效。", path: ["literal"] },
);

const testerSchema = z.object({
  sample: z.string().trim().min(1).max(4_000),
  scope: z.enum(CONTENT_RISK_SCOPES),
});

const deleteSchema = z.object({
  key: z.string().trim().regex(/^[a-z0-9-]{3,60}$/),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("content.review");
    const rows = await getDatabase()
      .select()
      .from(contentSafetyRules)
      .orderBy(contentSafetyRules.effect, contentSafetyRules.key);
    const baselineKeys = new Set(DEFAULT_CONTENT_SAFETY_RULES.map((rule) => rule.key));
    return {
      evaluator: CONTENT_RISK_ALGORITHM_VERSION,
      mode: "versioned_rules",
      rules: mergeContentSafetyRules(
        DEFAULT_CONTENT_SAFETY_RULES.map((rule) => ({
          id: null,
          ...rule,
          notes: "代码内置安全基线；同名数据库规则可覆盖或停用该规则。",
          createdAt: null,
          updatedAt: null,
        })),
        rows,
      ).map((rule) => ({ ...rule, builtIn: baselineKeys.has(rule.key) })),
    };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("content.review");
    const input = testerSchema.parse(await request.json());
    const matches = matchContentSafetyRules(
      { body: input.sample, scope: input.scope },
      await loadContentSafetyRules(),
    );
    return {
      matched: matches.length > 0,
      matches: matches.map((rule) => ({
        key: rule.key,
        literal: rule.literal,
        category: rule.category,
        severity: rule.severity ?? "medium",
        effect: rule.effect,
        scopes: rule.scopes ?? ["post", "comment"],
      })),
    };
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requirePlatformCapability("content.review");
    const input = ruleSchema.parse(await request.json());
    // 内置基线可以被停用（enabled=false）或调整允许词，但不能改匹配内容/效果/原因代码，
    // 否则任何审核操作员都能把 BLOCK 规则降级成 SIGNAL，等于绕过安全基线。
    const baseline = DEFAULT_CONTENT_SAFETY_RULES.find((rule) => rule.key === input.key);
    if (baseline) {
      const matchMode = baseline.matchMode ?? "literal";
      const weakened =
        input.literal !== baseline.literal ||
        input.matchMode !== matchMode ||
        input.effect !== baseline.effect ||
        input.reasonCode !== baseline.reasonCode;
      if (weakened) {
        throw new ApiError(
          409,
          "baseline_rule_override_forbidden",
          "内置安全基线的匹配内容、匹配方式和处置效果不能修改；如需调整请新增自定义规则，或停用原规则（enabled=false）。",
        );
      }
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
          .from(contentSafetyRules)
          .where(eq(contentSafetyRules.key, existingAudit.targetId))
          .limit(1);
        if (current) return current;
      }
      const [before] = await tx
        .select()
        .from(contentSafetyRules)
        .where(eq(contentSafetyRules.key, input.key))
        .limit(1);
      const [updated] = await tx
        .insert(contentSafetyRules)
        .values({
          key: input.key,
          literal: input.literal,
          matchMode: input.matchMode,
          severity: input.severity,
          allowlist: input.allowlist,
          scopes: input.scopes,
          category: input.category,
          effect: input.effect,
          reasonCode: input.reasonCode,
          notes: input.notes,
          enabled: input.enabled,
          version: (before?.version ?? 0) + 1,
          updatedByStaffId: actor.staffAccount.id,
        })
        .onConflictDoUpdate({
          target: contentSafetyRules.key,
          set: {
            literal: input.literal,
            matchMode: input.matchMode,
            severity: input.severity,
            allowlist: input.allowlist,
            scopes: input.scopes,
            category: input.category,
            effect: input.effect,
            reasonCode: input.reasonCode,
            notes: input.notes,
            enabled: input.enabled,
            version: (before?.version ?? 0) + 1,
            updatedByStaffId: actor.staffAccount.id,
            updatedAt: new Date(),
          },
        })
        .returning();
      if (!updated)
        throw new ApiError(409, "safety_rule_conflict", "安全规则保存冲突，请刷新后重试。");
      await tx.insert(platformAuditLogs).values({
        actorStaffId: actor.staffAccount.id,
        capability: "content.review",
        action: "content_safety_rule_update",
        targetType: "content_safety_rule",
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

export async function DELETE(request: Request) {
  return withApi(async () => {
    const actor = await requirePlatformCapability("content.review");
    const input = deleteSchema.parse(await request.json());
    if (DEFAULT_CONTENT_SAFETY_RULES.some((rule) => rule.key === input.key)) {
      throw new ApiError(409, "baseline_rule_delete_forbidden", "内置安全基线不能删除；如需停用，请编辑规则并关闭启用状态。" );
    }
    const db = getDatabase();
    return db.transaction(async (tx) => {
      const [replay] = await tx
        .select({ id: platformAuditLogs.id })
        .from(platformAuditLogs)
        .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (replay) return { ok: true, replayed: true };
      const [existing] = await tx
        .select()
        .from(contentSafetyRules)
        .where(eq(contentSafetyRules.key, input.key))
        .limit(1);
      if (!existing) throw new ApiError(404, "safety_rule_not_found", "安全规则不存在或已删除。" );
      await tx.delete(contentSafetyRules).where(eq(contentSafetyRules.key, input.key));
      await tx.insert(platformAuditLogs).values({
        actorStaffId: actor.staffAccount.id,
        capability: "content.review",
        action: "content_safety_rule_delete",
        targetType: "content_safety_rule",
        targetId: input.key,
        idempotencyKey: input.idempotencyKey,
        reason: input.reason,
        metadata: { deletedVersion: existing.version },
      });
      return { ok: true, replayed: false };
    });
  });
}
