import { and, desc, eq, inArray } from "drizzle-orm";

import type { ModerationReasonCode } from "@/lib/moderation";
import { ApiError } from "@/lib/server/api-response";
import { evaluateBadgesForUser } from "@/lib/server/badge-engine";
import { recordServerCircleContribution } from "@/lib/server/circle-governance";
import { getDatabase } from "@/lib/server/db/client";
import {
  comments,
  contentRiskEvaluations,
  moderationActions,
  moderationAuditLogs,
  moderationCases,
  notifications,
  platformAuditLogs,
  posts,
  reports,
} from "@/lib/server/db/schema";
import {
  applyModerationAction,
  toModerationActionViewModel,
} from "@/lib/server/moderation-service";
import { recordFirstCommentGrowth, recordFirstPostGrowth } from "@/lib/server/growth";

type ReviewTargetType = "post" | "comment";
type ReviewDecision = "approve" | "limit" | "remove";

async function loadReviewTarget(targetType: ReviewTargetType, targetId: string) {
  const db = getDatabase();
  const [latestEvaluation] = await db
    .select({ contentRevision: contentRiskEvaluations.contentRevision })
    .from(contentRiskEvaluations)
    .where(
      and(
        eq(contentRiskEvaluations.targetType, targetType),
        eq(contentRiskEvaluations.targetId, targetId),
      ),
    )
    .orderBy(desc(contentRiskEvaluations.createdAt))
    .limit(1);
  if (targetType === "post") {
    const [row] = await db
      .select({
        id: posts.id,
        ownerId: posts.authorId,
        title: posts.title,
        body: posts.body,
        auditStatus: posts.auditStatus,
        moderationVisibility: posts.moderationVisibility,
        circleId: posts.circleId,
        type: posts.type,
        publicationState: posts.publicationState,
        visibility: posts.visibility,
        deletedAt: posts.deletedAt,
      })
      .from(posts)
      .where(eq(posts.id, targetId))
      .limit(1);
    if (!row) throw new ApiError(404, "not_found", "帖子不存在。");
    return {
      ...row,
      title: row.title || row.body.slice(0, 80) || "帖子内容",
      postId: row.id,
      contentRevision: latestEvaluation?.contentRevision ?? "initial",
    };
  }
  const [row] = await db
    .select({
      id: comments.id,
      ownerId: comments.authorId,
      body: comments.body,
      auditStatus: comments.auditStatus,
      moderationVisibility: comments.moderationVisibility,
      postId: comments.postId,
      postOwnerId: posts.authorId,
      deletedAt: comments.deletedAt,
      circleId: posts.circleId,
      type: posts.type,
      publicationState: posts.publicationState,
    })
    .from(comments)
    .innerJoin(posts, eq(posts.id, comments.postId))
    .where(eq(comments.id, targetId))
    .limit(1);
  if (!row) throw new ApiError(404, "not_found", "评论不存在。");
  return {
    ...row,
    title: row.body.slice(0, 80) || "评论内容",
    contentRevision: latestEvaluation?.contentRevision ?? "initial",
  };
}

type ReviewTransaction = Parameters<
  Parameters<ReturnType<typeof getDatabase>["transaction"]>[0]
>[0];

async function ensureReviewCase(input: {
  targetType: ReviewTargetType;
  targetId: string;
  ownerId: string;
  title: string;
  actorStaffId: string;
  actorRole: "owner" | "reviewer";
}, transaction?: ReviewTransaction) {
  const db = getDatabase();
  const execute = async (tx: ReviewTransaction) => {
    const [existing] = await tx
      .select()
      .from(moderationCases)
      .where(
        and(
          eq(moderationCases.targetType, input.targetType),
          eq(moderationCases.targetId, input.targetId),
          inArray(moderationCases.status, ["open", "in_review"]),
        ),
      )
      .limit(1);
    if (existing) {
      const assignee = existing.assignedStaffId ?? existing.assignedTo;
      if (assignee && assignee !== input.actorStaffId && input.actorRole !== "owner") {
        throw new ApiError(
          409,
          "case_assigned_elsewhere",
          "该内容已由其他审核员处理，请刷新队列。",
        );
      }
      if (!assignee) {
        const [claimed] = await tx
          .update(moderationCases)
          .set({
            assignedStaffId: input.actorStaffId,
            status: "in_review",
            updatedAt: new Date(),
          })
          .where(eq(moderationCases.id, existing.id))
          .returning();
        return claimed ?? existing;
      }
      return existing;
    }
    const [created] = await tx
      .insert(moderationCases)
      .values({
        source: "staff_review",
        targetType: input.targetType,
        targetId: input.targetId,
        targetOwnerId: input.ownerId,
        targetTitle: input.title,
        status: "in_review",
        assignedStaffId: input.actorStaffId,
        snapshot: { title: input.title, ownerId: input.ownerId },
      })
      .returning();
    if (!created)
      throw new ApiError(409, "case_conflict", "审核队列已变化，请刷新后重试。");
    await tx.insert(moderationAuditLogs).values({
      caseId: created.id,
      actorStaffId: input.actorStaffId,
      eventType: "staff_case_created",
      entityType: "moderation_case",
      entityId: created.id,
      detail: { source: "content_review" },
    });
    return created;
  };
  return transaction ? execute(transaction) : db.transaction(execute);
}

async function recordApprovedGrowth(
  targetType: ReviewTargetType,
  target: Awaited<ReturnType<typeof loadReviewTarget>>,
) {
  if (targetType === "post" && target.publicationState === "published") {
    if (target.circleId && target.type === "circle") {
      await recordServerCircleContribution({
        eventKey: `circle-post:${target.id}`,
        circleId: target.circleId,
        userId: target.ownerId,
        type: "approved_post",
        entityType: "post",
        entityId: target.id,
      });
    }
    await recordFirstPostGrowth(target.ownerId, target.id);
  }
  if (targetType === "comment" && target.circleId) {
    await recordServerCircleContribution({
      eventKey: `circle-comment:${target.id}`,
      circleId: target.circleId,
      userId: target.ownerId,
      type: "valid_comment",
      entityType: "comment",
      entityId: target.id,
    });
  }
  if (
    targetType === "comment" &&
    "postOwnerId" in target &&
    target.postOwnerId !== target.ownerId
  )
    await recordFirstCommentGrowth(target.ownerId, target.id);
  await evaluateBadgesForUser(target.ownerId);
}

export async function reviewContent(input: {
  targetType: ReviewTargetType;
  targetId: string;
  decision: ReviewDecision;
  reasonCode: ModerationReasonCode;
  reason: string;
  actorStaffId: string;
  actorRole: "owner" | "reviewer";
  idempotencyKey: string;
}) {
  const db = getDatabase();
  const target = await loadReviewTarget(input.targetType, input.targetId);
  if (input.decision !== "approve") {
    const [existingAction] = await db
      .select()
      .from(moderationActions)
      .where(eq(moderationActions.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existingAction) {
      return {
        decision: input.decision,
        action: toModerationActionViewModel(existingAction),
      };
    }
    const reviewCase = await ensureReviewCase({
      targetType: input.targetType,
      targetId: input.targetId,
      ownerId: target.ownerId,
      title: target.title,
      actorStaffId: input.actorStaffId,
      actorRole: input.actorRole,
    });
    const action = await applyModerationAction({
      caseId: reviewCase.id,
      expectedVersion: reviewCase.version,
      actionType:
        input.decision === "limit" ? "content_hide" : "content_remove",
      reasonCode: input.reasonCode,
      userMessage:
        input.decision === "remove"
          ? `${input.reason} 相关成长记录会按有效贡献重新校准。`
          : input.reason,
      internalNote: `内容风险审核：${input.reason}`,
      expiresAt: null,
      actorId: input.actorStaffId,
      actorRole: input.actorRole,
      canOverrideAssignment: input.actorRole === "owner",
      idempotencyKey: input.idempotencyKey,
    });
    await db
      .insert(platformAuditLogs)
      .values({
        actorStaffId: input.actorStaffId,
        capability:
          input.decision === "limit" ? "content.hide" : "content.delete",
        action: `content_review_${input.decision}`,
        targetType: input.targetType,
        targetId: input.targetId,
        idempotencyKey: `${input.idempotencyKey}:platform`,
        reason: input.reason,
        metadata: { caseId: reviewCase.id },
      })
      .onConflictDoNothing();
    return { decision: input.decision, action };
  }

  const result = await db.transaction(async (tx) => {
    const [existingAudit] = await tx
      .select({ id: platformAuditLogs.id })
      .from(platformAuditLogs)
      .where(eq(platformAuditLogs.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existingAudit) return { idempotent: true };

    const currentCase = await ensureReviewCase({
      targetType: input.targetType,
      targetId: input.targetId,
      ownerId: target.ownerId,
      title: target.title,
      actorStaffId: input.actorStaffId,
      actorRole: input.actorRole,
    }, tx);
    const assignee = currentCase.assignedStaffId ?? currentCase.assignedTo;
    if (assignee && assignee !== input.actorStaffId && input.actorRole !== "owner") {
      throw new ApiError(
        409,
        "case_assigned_elsewhere",
        "该内容已由其他审核员处理，请刷新队列。",
      );
    }
    const now = new Date();
    if (input.targetType === "post") {
      const discoverable =
        target.publicationState === "published" &&
        "visibility" in target &&
        target.visibility === "public" &&
        !target.deletedAt;
      await tx
        .update(posts)
        .set({
          auditStatus: "approved",
          moderationVisibility: "public",
          moderationRiskLevel: "LOW",
          moderationRiskScore: 0,
          moderationReasonCodes: [],
          moderationEvaluatedAt: now,
          searchEligible: discoverable,
          recommendationEligible: discoverable,
          updatedAt: now,
        })
        .where(eq(posts.id, input.targetId));
    } else {
      await tx
        .update(comments)
        .set({
          auditStatus: "approved",
          moderationVisibility: "public",
          moderationRiskLevel: "LOW",
          moderationRiskScore: 0,
          moderationReasonCodes: [],
          moderationEvaluatedAt: now,
          updatedAt: now,
        })
        .where(eq(comments.id, input.targetId));
    }
    await tx
      .update(moderationCases)
      .set({
        status: "no_violation",
        assignedTo: null,
        assignedStaffId: input.actorStaffId,
        resolvedAt: now,
        updatedAt: now,
        version: currentCase.version + 1,
      })
      .where(eq(moderationCases.id, currentCase.id));
    await tx
      .update(reports)
      .set({
        status: "dismissed",
        handlingNote: input.reason,
        handledBy: null,
        handledByStaffId: input.actorStaffId,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(eq(reports.caseId, currentCase.id));
    await tx.insert(moderationAuditLogs).values({
      caseId: currentCase.id,
      actorStaffId: input.actorStaffId,
      eventType: "human_review_no_violation",
      entityType: input.targetType,
      entityId: input.targetId,
      detail: {
        from: target.auditStatus,
        to: "approved",
        automatedRiskCleared: true,
        priorRiskPreservedInEvaluationHistory: true,
      },
      note: input.reason,
    });
    const meaningfulTransition =
      target.auditStatus !== "approved" || target.moderationVisibility !== "public";
    if (meaningfulTransition) {
      await tx
        .insert(notifications)
        .values({
          recipientId: target.ownerId,
          category: "system",
          presentation: "important",
          eventKey: `content-review:${input.targetType}:${input.targetId}:${target.contentRevision}:approved`,
          entityType: input.targetType,
          entityId: input.targetId,
          title: input.targetType === "post" ? "内容审核已通过" : "评论审核已通过",
          body: `${input.reason} 当前内容已恢复正常展示；对应成长贡献已确认，无需其他操作。`,
        })
        .onConflictDoNothing();
    }
    await tx.insert(platformAuditLogs).values({
      actorStaffId: input.actorStaffId,
      capability: "content.review",
      action: "content_review_approve",
      targetType: input.targetType,
      targetId: input.targetId,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: { caseId: currentCase.id },
    });
    return { idempotent: false };
  });
  if (!result.idempotent) await recordApprovedGrowth(input.targetType, target);
  return { decision: input.decision, idempotent: result.idempotent };
}
