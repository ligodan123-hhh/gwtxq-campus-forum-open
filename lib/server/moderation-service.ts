import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";

import {
  APPEALABLE_ACTIONS,
  canAppealAction,
  getAppealDeadline,
  moderationActionLabels,
  type AppealViewModel,
  type EffectiveRestrictionSummary,
  type ModerationActionType,
  type ModerationActionViewModel,
  type ModerationCapability,
  type ModerationReasonCode,
  type ModerationTargetSnapshot,
  type ModerationTargetType,
} from "@/lib/moderation";
import { ApiError } from "@/lib/server/api-response";
import { revokeModeratedCircleContributions, restoreModeratedCircleContributions, type ModeratedContributionRevocation } from "@/lib/server/circle-governance";
import { enqueueContentReconciliation, processContentReconciliation } from "@/lib/server/content-reconciliation";
import { resolveReportTarget, toReportViewModel } from "@/lib/server/data/reports";
import { getDatabase } from "@/lib/server/db/client";
import {
  circles,
  circleContributionEvents,
  comments,
  messages,
  moderationActions,
  moderationAppeals,
  moderationAuditLogs,
  moderationCases,
  notifications,
  organizations,
  posts,
  reports,
  staffAccounts,
} from "@/lib/server/db/schema";
import type { StaffAccountRole } from "@/lib/server/auth/staff";

const RESTRICTED_BY_SUSPENSION = new Set<ModerationCapability>([
  "content.publish",
  "content.edit",
  "comment.publish",
  "message.send",
  "conversation.create",
  "circle.create",
  "circle.manage",
  "circle.join",
  "workflow.create",
  "social.interact",
  "profile.public_update",
  "profile.private_update",
  "media.upload",
]);

const RESTRICTED_BY_POSTING = new Set<ModerationCapability>([
  "content.publish",
  "content.edit",
  "comment.publish",
  "circle.create",
  "circle.manage",
  "media.upload",
]);

const RESTRICTED_BY_DM = new Set<ModerationCapability>([
  "message.send",
  "conversation.create",
]);

function actionStatus(
  action: typeof moderationActions.$inferSelect,
  now = new Date(),
) {
  if (action.status === "active" && action.expiresAt && action.expiresAt <= now)
    return "expired" as const;
  return action.status;
}

export function toModerationActionViewModel(
  action: typeof moderationActions.$inferSelect,
  now = new Date(),
): ModerationActionViewModel {
  const status = actionStatus(action, now);
  const createdAt = action.createdAt.toISOString();
  return {
    id: action.id,
    caseId: action.caseId,
    supersedesActionId: action.supersedesActionId,
    targetType: action.targetType,
    targetId: action.targetId,
    subjectUserId: action.subjectUserId,
    actionType: action.actionType,
    status,
    reasonCode: action.reasonCode as ModerationReasonCode,
    userMessage: action.userMessage,
    startsAt: action.startsAt.toISOString(),
    expiresAt: action.expiresAt?.toISOString() ?? null,
    createdBy: action.createdByStaffId ?? action.createdBy ?? "unknown",
    revokedAt: action.revokedAt?.toISOString() ?? null,
    revokeReason: action.revokeReason,
    createdAt,
    appealEligible: canAppealAction(
      { actionType: action.actionType, createdAt, status },
      now,
    ),
    appealDeadline: APPEALABLE_ACTIONS.has(action.actionType)
      ? getAppealDeadline(action.createdAt).toISOString()
      : null,
  };
}

export function toAppealViewModel(
  appeal: typeof moderationAppeals.$inferSelect,
  action: typeof moderationActions.$inferSelect,
): AppealViewModel {
  return {
    id: appeal.id,
    actionId: appeal.actionId,
    appellantId: appeal.appellantId,
    statement: appeal.statement,
    status: appeal.status,
    reviewerId: appeal.reviewerStaffId ?? appeal.reviewerId,
    decisionNote: appeal.decisionNote,
    submittedAt: appeal.submittedAt.toISOString(),
    decidedAt: appeal.decidedAt?.toISOString() ?? null,
    action: toModerationActionViewModel(action),
  };
}

export async function getEffectiveRestrictions(
  userId: string,
): Promise<EffectiveRestrictionSummary> {
  const now = new Date();
  const rows = await getDatabase()
    .select()
    .from(moderationActions)
    .where(
      and(
        eq(moderationActions.subjectUserId, userId),
        eq(moderationActions.status, "active"),
        or(
          isNull(moderationActions.expiresAt),
          gt(moderationActions.expiresAt, now),
        ),
      ),
    )
    .orderBy(desc(moderationActions.createdAt));
  const actions = rows.map((row) => toModerationActionViewModel(row, now));
  return {
    suspended: actions.some((item) => item.actionType === "account_suspend"),
    postingRestricted: actions.some(
      (item) => item.actionType === "posting_restrict",
    ),
    dmRestricted: actions.some((item) => item.actionType === "dm_restrict"),
    actions,
  };
}

export async function assertModerationCapability(
  userId: string,
  capability: ModerationCapability,
) {
  const summary = await getEffectiveRestrictions(userId);
  const blockingAction = summary.actions.find((action) => {
    if (
      action.actionType === "account_suspend" &&
      RESTRICTED_BY_SUSPENSION.has(capability)
    )
      return true;
    if (
      action.actionType === "posting_restrict" &&
      RESTRICTED_BY_POSTING.has(capability)
    )
      return true;
    return (
      action.actionType === "dm_restrict" && RESTRICTED_BY_DM.has(capability)
    );
  });
  if (!blockingAction) return summary;
  throw new ApiError(
    403,
    "moderation_restricted",
    blockingAction.userMessage || "当前账号暂时无法执行这项操作。",
    {
      actionId: blockingAction.id,
      actionType: blockingAction.actionType,
      expiresAt: blockingAction.expiresAt,
      appealEligible: blockingAction.appealEligible,
      appealUrl: "/settings/safety?tab=status",
    },
  );
}

export async function createReportWithCase(input: {
  reporterId: string;
  targetType: ModerationTargetType;
  targetId: string;
  reason: string;
  detail: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  const [existing] = await db
    .select()
    .from(reports)
    .where(eq(reports.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing) return toReportViewModel(existing);

  const target = await resolveReportTarget(
    input.reporterId,
    input.targetType,
    input.targetId,
  );
  const now = new Date();
  return db.transaction(async (tx) => {
    let [moderationCase] = await tx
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
    if (!moderationCase) {
      const [created] = await tx
        .insert(moderationCases)
        .values({
          source: "report",
          targetType: input.targetType,
          targetId: input.targetId,
          targetOwnerId: target.ownerId ?? null,
          targetTitle: target.title,
          snapshot: target.snapshot ?? { title: target.title },
          firstReportedAt: now,
          lastReportedAt: now,
        })
        .onConflictDoNothing()
        .returning();
      moderationCase = created;
      if (!moderationCase) {
        [moderationCase] = await tx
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
      }
    }
    if (!moderationCase)
      throw new ApiError(409, "case_conflict", "举报案件创建冲突，请重试。");
    await tx
      .update(moderationCases)
      .set({
        targetOwnerId: target.ownerId ?? moderationCase.targetOwnerId,
        targetTitle: target.title,
        snapshot: target.snapshot ?? moderationCase.snapshot,
        lastReportedAt: now,
        updatedAt: now,
        version: sql`${moderationCases.version} + 1`,
      })
      .where(eq(moderationCases.id, moderationCase.id));
    const [createdReport] = await tx
      .insert(reports)
      .values({
        caseId: moderationCase.id,
        reporterId: input.reporterId,
        targetType: input.targetType,
        targetId: input.targetId,
        targetTitle: target.title,
        targetSnapshot: target.snapshot ?? { title: target.title },
        reason: input.reason,
        detail: input.detail,
        idempotencyKey: input.idempotencyKey,
      })
      .returning();
    await tx.insert(moderationAuditLogs).values({
      caseId: moderationCase.id,
      actorId: input.reporterId,
      eventType: "report_received",
      entityType: "report",
      entityId: createdReport.id,
      detail: { reason: input.reason },
    });
    return toReportViewModel(createdReport);
  });
}

function validateActionTarget(
  targetType: ModerationTargetType,
  actionType: ModerationActionType,
  subjectUserId: string | null,
) {
  if (
    actionType === "content_hide" &&
    !["post", "comment", "message"].includes(targetType)
  )
    throw new ApiError(400, "invalid_action", "该对象不能使用隐藏内容处置。");
  if (
    actionType === "content_remove" &&
    !["post", "comment"].includes(targetType)
  )
    throw new ApiError(400, "invalid_action", "只有帖子和评论可以执行平台移除。");
  if (actionType === "circle_freeze" && targetType !== "circle")
    throw new ApiError(400, "invalid_action", "只有普通圈子可以冻结。");
  if (actionType === "organization_freeze" && targetType !== "organization")
    throw new ApiError(400, "invalid_action", "只有校园组织可以冻结。");
  if (
    ["user_warning", "posting_restrict", "dm_restrict", "account_suspend"].includes(
      actionType,
    ) &&
    !subjectUserId
  )
    throw new ApiError(400, "subject_required", "无法确定该处置对应的用户。");
}

function contentModerationNotificationTitle(
  targetType: ModerationTargetType,
  actionType: ModerationActionType,
) {
  if (actionType === "content_remove") {
    return targetType === "comment"
      ? "你的评论已被移除"
      : "你的帖子已被下架";
  }
  if (actionType === "content_hide") {
    return targetType === "comment"
      ? "你的评论已被限制展示"
      : "你的帖子已被限制传播";
  }
  return moderationActionLabels[actionType];
}

function restoredContentNotificationTitle(
  targetType: ModerationTargetType,
  actionType: ModerationActionType,
) {
  if (!["content_hide", "content_remove"].includes(actionType))
    return "平台处置已更新";
  return targetType === "comment"
    ? "你的评论已恢复展示"
    : "你的帖子已恢复展示";
}

function validateExpiry(actionType: ModerationActionType, expiresAt: Date | null) {
  if (
    expiresAt &&
    [
      "content_hide",
      "content_remove",
      "user_warning",
      "circle_freeze",
      "organization_freeze",
    ].includes(actionType)
  ) {
    throw new ApiError(
      400,
      "expiry_not_supported",
      "该处置需要通过撤销或申诉恢复，不能设置自动到期时间。",
    );
  }
  if (
    ["posting_restrict", "dm_restrict"].includes(actionType) &&
    (!expiresAt || expiresAt <= new Date())
  )
    throw new ApiError(400, "expiry_required", "限时处置必须选择未来的到期时间。");
  if (expiresAt && expiresAt <= new Date())
    throw new ApiError(400, "invalid_expiry", "到期时间必须晚于当前时间。");
}

type ModerationTransaction = Parameters<
  Parameters<ReturnType<typeof getDatabase>["transaction"]>[0]
>[0];

const AUDIT_STATUSES = ["pending", "approved", "rejected", "hidden"] as const;
type AuditStatus = (typeof AUDIT_STATUSES)[number];

function asAuditStatus(value: unknown): AuditStatus | null {
  return AUDIT_STATUSES.includes(value as AuditStatus)
    ? (value as AuditStatus)
    : null;
}

const MODERATION_VISIBILITIES = ["public", "limited", "held", "removed"] as const;
type ModerationVisibility = (typeof MODERATION_VISIBILITIES)[number];

function asModerationVisibility(value: unknown): ModerationVisibility | null {
  return MODERATION_VISIBILITIES.includes(value as ModerationVisibility)
    ? (value as ModerationVisibility)
    : null;
}

function restoredDiscoveryEligibility(
  previousState: Record<string, unknown>,
  key: "searchEligible" | "recommendationEligible",
  auditStatus: AuditStatus,
) {
  return typeof previousState[key] === "boolean"
    ? previousState[key]
    : auditStatus === "approved";
}

async function resolvePreviousModerationState(
  tx: ModerationTransaction,
  input: {
    targetType: ModerationTargetType;
    targetId: string;
    actionType: "content_hide" | "circle_freeze";
    currentStatus: AuditStatus;
  },
) {
  const content = input.targetType === "post" || input.targetType === "comment";
  if (!content && input.currentStatus !== "hidden") return null;
  const [priorAction] = await tx
    .select({ previousState: moderationActions.previousState })
    .from(moderationActions)
    .where(
      and(
        eq(moderationActions.targetType, input.targetType),
        eq(moderationActions.targetId, input.targetId),
        content
          ? inArray(moderationActions.actionType, ["content_hide", "content_remove"])
          : eq(moderationActions.actionType, input.actionType),
        eq(moderationActions.status, "active"),
      ),
    )
    .orderBy(asc(moderationActions.createdAt))
    .limit(1);
  return priorAction?.previousState ?? null;
}

async function lockModeratedComment(tx: ModerationTransaction, commentId: string) {
  const [source] = await tx.select({ postId: comments.postId }).from(comments).where(eq(comments.id, commentId)).limit(1);
  if (!source) throw new ApiError(404, "target_missing", "评论已不存在。");
  const [post] = await tx.select({ id: posts.id }).from(posts).where(eq(posts.id, source.postId)).for("share").limit(1);
  if (!post) throw new ApiError(404, "target_missing", "帖子已不存在。");
  const [comment] = await tx.select().from(comments)
    .where(and(eq(comments.id, commentId), eq(comments.postId, post.id))).for("update").limit(1);
  if (!comment) throw new ApiError(404, "target_missing", "评论已不存在。");
  return comment;
}

type ApplyModerationActionInput = {
  caseId: string;
  expectedVersion: number;
  actionType: ModerationActionType;
  reasonCode: ModerationReasonCode;
  userMessage: string;
  internalNote: string;
  expiresAt: Date | null;
  actorId: string;
  actorRole: StaffAccountRole;
  idempotencyKey: string;
  canOverrideAssignment?: boolean;
  supersedesActionId?: string | null;
  notifySubject?: boolean;
};

async function applyModerationActionInTransaction(
  tx: ModerationTransaction,
  input: ApplyModerationActionInput,
) {
  const [existing] = await tx
    .select()
    .from(moderationActions)
    .where(eq(moderationActions.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing) return toModerationActionViewModel(existing);
  validateExpiry(input.actionType, input.expiresAt);
  const now = new Date();
  if (input.actorRole === "reviewer") {
    if (input.actionType === "account_suspend") {
      const maxExpiry = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1_000);
      if (!input.expiresAt || input.expiresAt > maxExpiry) {
        throw new ApiError(
          403,
          "reviewer_duration_exceeded",
          "审核员停用账号最长 7 天；更长期或永久处罚需要创始人处理。",
        );
      }
    }
    if (["posting_restrict", "dm_restrict"].includes(input.actionType)) {
      const maxExpiry = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1_000);
      if (!input.expiresAt || input.expiresAt > maxExpiry) {
        throw new ApiError(
          403,
          "reviewer_duration_exceeded",
          "审核员限制发布或私信最长 30 天。",
        );
      }
    }
  }
    const [item] = await tx
      .select()
      .from(moderationCases)
      .where(eq(moderationCases.id, input.caseId))
      .limit(1);
    if (!item) throw new ApiError(404, "not_found", "治理案件不存在。");
    if (!["open", "in_review"].includes(item.status))
      throw new ApiError(409, "case_closed", "该案件已经结束。");
    if (item.version !== input.expectedVersion)
      throw new ApiError(409, "version_conflict", "案件已被更新，请刷新后重试。");
    if (
      !input.canOverrideAssignment &&
      (item.assignedStaffId ?? item.assignedTo) !== input.actorId
    ) {
      throw new ApiError(
        403,
        "case_assignment_required",
        "请先领取该案件，再执行治理处置。",
      );
    }
    validateActionTarget(item.targetType, input.actionType, item.targetOwnerId);
    let previousState: Record<string, unknown> = {};
    let contentScope: { postId: string; commentIds: string[]; userIds: string[]; includePost: boolean } | null = null;
    if (input.actionType === "content_hide") {
      if (item.targetType === "post") {
        const [target] = await tx
          .select({
            authorId: posts.authorId,
            auditStatus: posts.auditStatus,
            moderationVisibility: posts.moderationVisibility,
            searchEligible: posts.searchEligible,
            recommendationEligible: posts.recommendationEligible,
          })
          .from(posts)
          .where(eq(posts.id, item.targetId))
          .for("update")
          .limit(1);
        if (!target) throw new ApiError(404, "target_missing", "帖子已不存在。");
        const priorState = await resolvePreviousModerationState(tx, {
            targetType: item.targetType,
            targetId: item.targetId,
            actionType: "content_hide",
            currentStatus: target.auditStatus,
          });
        previousState = {
          auditStatus:
            asAuditStatus(priorState?.auditStatus) ?? target.auditStatus,
          moderationVisibility:
            asModerationVisibility(priorState?.moderationVisibility) ??
            target.moderationVisibility,
          searchEligible:
            typeof priorState?.searchEligible === "boolean"
              ? priorState.searchEligible
              : target.searchEligible,
          recommendationEligible:
            typeof priorState?.recommendationEligible === "boolean"
              ? priorState.recommendationEligible
              : target.recommendationEligible,
        };
        await tx
          .update(posts)
          .set({
            auditStatus: "hidden",
            moderationVisibility: "limited",
            searchEligible: false,
            recommendationEligible: false,
            updatedAt: now,
          })
          .where(eq(posts.id, item.targetId));
        const affected = await tx.select({ id: comments.id, authorId: comments.authorId }).from(comments)
          .where(eq(comments.postId, item.targetId)).orderBy(asc(comments.id)).for("update");
        contentScope = { postId: item.targetId, commentIds: affected.map((row) => row.id),
          userIds: [target.authorId, ...affected.map((row) => row.authorId)], includePost: true };
      } else if (item.targetType === "comment") {
        const target = await lockModeratedComment(tx, item.targetId);
        const priorState = await resolvePreviousModerationState(tx, {
            targetType: item.targetType,
            targetId: item.targetId,
            actionType: "content_hide",
            currentStatus: target.auditStatus,
          });
        previousState = {
          auditStatus:
            asAuditStatus(priorState?.auditStatus) ?? target.auditStatus,
          moderationVisibility:
            asModerationVisibility(priorState?.moderationVisibility) ??
            target.moderationVisibility,
        };
        await tx
          .update(comments)
          .set({
            auditStatus: "hidden",
            moderationVisibility: "limited",
            updatedAt: now,
          })
          .where(eq(comments.id, item.targetId));
        contentScope = { postId: target.postId, commentIds: [target.id], userIds: [target.authorId], includePost: false };
      } else {
        const [target] = await tx
          .select({ auditStatus: messages.auditStatus })
          .from(messages)
          .where(eq(messages.id, item.targetId))
          .limit(1);
        if (!target) throw new ApiError(404, "target_missing", "消息已不存在。");
        const priorState = await resolvePreviousModerationState(tx, {
            targetType: item.targetType,
            targetId: item.targetId,
            actionType: "content_hide",
            currentStatus: target.auditStatus,
          });
        previousState = {
          auditStatus:
            asAuditStatus(priorState?.auditStatus) ?? target.auditStatus,
        };
        await tx.update(messages).set({ auditStatus: "hidden" }).where(eq(messages.id, item.targetId));
      }
    } else if (input.actionType === "content_remove") {
      const markerRows = await tx.execute(sql`select (date_trunc('milliseconds', clock_timestamp()) + interval '1 microsecond')::text as marker`);
      const removalMarker = (markerRows as unknown as Array<{ marker: string }>)[0]?.marker;
      if (!removalMarker) throw new Error("Could not create moderation removal marker");
      if (item.targetType === "post") {
        const [target] = await tx
          .select({
            authorId: posts.authorId,
            deletedAt: posts.deletedAt,
            auditStatus: posts.auditStatus,
            moderationVisibility: posts.moderationVisibility,
            searchEligible: posts.searchEligible,
            recommendationEligible: posts.recommendationEligible,
          })
          .from(posts)
          .where(eq(posts.id, item.targetId))
          .for("update")
          .limit(1);
        if (!target)
          throw new ApiError(404, "target_missing", "帖子已不存在。");
        if (target.deletedAt)
          throw new ApiError(
            409,
            "target_already_removed",
            "该帖子已经被作者删除或被平台移除。",
          );
        const priorState = await resolvePreviousModerationState(tx, {
          targetType: item.targetType, targetId: item.targetId, actionType: "content_hide", currentStatus: target.auditStatus,
        });
        previousState = {
          deletedAt: null,
          moderationRemovedAt: removalMarker,
          auditStatus: asAuditStatus(priorState?.auditStatus) ?? target.auditStatus,
          moderationVisibility: asModerationVisibility(priorState?.moderationVisibility) ?? target.moderationVisibility,
          searchEligible: typeof priorState?.searchEligible === "boolean" ? priorState.searchEligible : target.searchEligible,
          recommendationEligible: typeof priorState?.recommendationEligible === "boolean" ? priorState.recommendationEligible : target.recommendationEligible,
        };
        await tx
          .update(posts)
          .set({
            deletedAt: sql`${removalMarker}::timestamptz`,
            auditStatus: "rejected",
            moderationVisibility: "removed",
            searchEligible: false,
            recommendationEligible: false,
            updatedAt: now,
          })
          .where(eq(posts.id, item.targetId));
        const affected = await tx.select({ id: comments.id, authorId: comments.authorId }).from(comments)
          .where(eq(comments.postId, item.targetId)).orderBy(asc(comments.id)).for("update");
        contentScope = { postId: item.targetId, commentIds: affected.map((row) => row.id),
          userIds: [target.authorId, ...affected.map((row) => row.authorId)], includePost: true };
      } else {
        const target = await lockModeratedComment(tx, item.targetId);
        if (target.deletedAt)
          throw new ApiError(
            409,
            "target_already_removed",
            "该评论已经被作者删除或被平台移除。",
          );
        const priorState = await resolvePreviousModerationState(tx, {
          targetType: item.targetType, targetId: item.targetId, actionType: "content_hide", currentStatus: target.auditStatus,
        });
        previousState = {
          deletedAt: null,
          moderationRemovedAt: removalMarker,
          auditStatus: asAuditStatus(priorState?.auditStatus) ?? target.auditStatus,
          moderationVisibility: asModerationVisibility(priorState?.moderationVisibility) ?? target.moderationVisibility,
        };
        await tx
          .update(comments)
          .set({
            deletedAt: sql`${removalMarker}::timestamptz`,
            auditStatus: "rejected",
            moderationVisibility: "removed",
            updatedAt: now,
          })
          .where(eq(comments.id, item.targetId));
        contentScope = { postId: target.postId, commentIds: [target.id], userIds: [target.authorId], includePost: false };
      }
    } else if (input.actionType === "circle_freeze") {
      const [target] = await tx
        .select({ auditStatus: circles.auditStatus })
        .from(circles)
        .where(eq(circles.id, item.targetId))
        .limit(1);
      if (!target) throw new ApiError(404, "target_missing", "圈子已不存在。");
      const priorState = await resolvePreviousModerationState(tx, {
          targetType: item.targetType,
          targetId: item.targetId,
          actionType: "circle_freeze",
          currentStatus: target.auditStatus,
        });
      previousState = {
        auditStatus:
          asAuditStatus(priorState?.auditStatus) ?? target.auditStatus,
      };
      await tx.update(circles).set({ auditStatus: "hidden", updatedAt: now }).where(eq(circles.id, item.targetId));
    } else if (input.actionType === "organization_freeze") {
      const [target] = await tx
        .select({ status: organizations.status })
        .from(organizations)
        .where(eq(organizations.id, item.targetId))
        .limit(1);
      if (!target)
        throw new ApiError(404, "target_missing", "校园组织已不存在。");
      previousState = { organizationStatus: target.status };
      await tx
        .update(organizations)
        .set({ status: "suspended", updatedAt: now })
        .where(eq(organizations.id, item.targetId));
    }
    const actionId = randomUUID();
    if (contentScope) {
      const affected = await revokeModeratedCircleContributions(tx, {
        postId: contentScope.includePost ? contentScope.postId : undefined,
        commentIds: contentScope.commentIds,
        actionId,
      });
      previousState.moderationContributionRevocations = affected.revocations;
      await enqueueContentReconciliation(tx, [...new Set([...contentScope.userIds, ...affected.userIds])]
        .map((subjectId) => ({ kind: "user" as const, subjectId })));
    }
    const [action] = await tx
      .insert(moderationActions)
      .values({
        id: actionId,
        caseId: item.id,
        supersedesActionId: input.supersedesActionId ?? null,
        targetType: item.targetType,
        targetId: item.targetId,
        subjectUserId: item.targetOwnerId,
        actionType: input.actionType,
        reasonCode: input.reasonCode,
        userMessage: input.userMessage,
        internalNote: input.internalNote,
        previousState,
        expiresAt: input.expiresAt,
        createdByStaffId: input.actorId,
        idempotencyKey: input.idempotencyKey,
      })
      .returning();
    const [updatedCase] = await tx
      .update(moderationCases)
      .set({
        status: "actioned",
        assignedTo: null,
        assignedStaffId: input.actorId,
        resolvedAt: now,
        updatedAt: now,
        version: sql`${moderationCases.version} + 1`,
      })
      .where(
        and(
          eq(moderationCases.id, item.id),
          eq(moderationCases.version, input.expectedVersion),
        ),
      )
      .returning();
    if (!updatedCase)
      throw new ApiError(409, "version_conflict", "案件已被更新，请刷新后重试。");
    await tx
      .update(reports)
      .set({
        status: "resolved",
        handlingNote: "平台已完成核查并按社区规范处理。",
        handledBy: null,
        handledByStaffId: input.actorId,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(eq(reports.caseId, item.id));
    if (item.targetOwnerId && input.notifySubject !== false) {
      await tx
        .insert(notifications)
        .values({
          recipientId: item.targetOwnerId,
          actorId: null,
          category: "system",
          presentation: "important",
          eventKey: `moderation-result:${action.id}`,
          entityType: "moderation_action",
          entityId: action.id,
          title: contentModerationNotificationTitle(
            item.targetType,
            input.actionType,
          ),
          body: `${input.userMessage} 你可以前往“社区与安全”查看处理原因；如有异议，可在申诉期限内提交复核。`,
        })
        .onConflictDoNothing();
    }
    const reporters = await tx
      .select({ reporterId: reports.reporterId })
      .from(reports)
      .where(eq(reports.caseId, item.id));
    if (reporters.length) {
      await tx
        .insert(notifications)
        .values(
          [...new Set(reporters.map((row) => row.reporterId))].map((recipientId) => ({
            recipientId,
            actorId: null,
            category: "system",
            eventKey: `report-result:${item.id}:${recipientId}`,
            entityType: "report_case",
            entityId: item.id,
            title: "举报已处理",
            body: "平台已完成核查并按社区规范处理，感谢你的反馈。",
          })),
        )
        .onConflictDoNothing();
    }
    await tx.insert(moderationAuditLogs).values({
      caseId: item.id,
      actionId: action.id,
      actorStaffId: input.actorId,
      eventType: "action_applied",
      entityType: "moderation_action",
      entityId: action.id,
      detail: { actionType: input.actionType, expiresAt: input.expiresAt?.toISOString() ?? null },
      note: input.internalNote,
    });
    return toModerationActionViewModel(action);
}

export async function applyModerationAction(
  input: ApplyModerationActionInput,
) {
  const result = await getDatabase().transaction((tx) =>
    applyModerationActionInTransaction(tx, input),
  );
  if (result.subjectUserId && ["content_hide", "content_remove"].includes(result.actionType)) {
    try { await processContentReconciliation({ kind: "user", subjectId: result.subjectUserId }); }
    catch { /* The committed job remains available for retry. */ }
  }
  return result;
}

export async function updateModerationCase(input: {
  caseId: string;
  expectedVersion: number;
  operation: "claim" | "assign" | "release" | "no_violation";
  actorId: string;
  assignedTo?: string | null;
  canAssignOthers?: boolean;
  note?: string;
}) {
  const db = getDatabase();
  const now = new Date();
  return db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(moderationCases)
      .where(eq(moderationCases.id, input.caseId))
      .limit(1);
    if (!item) throw new ApiError(404, "not_found", "治理案件不存在。");
    if (item.version !== input.expectedVersion)
      throw new ApiError(409, "version_conflict", "案件已被更新，请刷新后重试。");
    if (!["open", "in_review"].includes(item.status))
      throw new ApiError(409, "case_closed", "该案件已经结束。");
    const currentAssignee = item.assignedStaffId ?? item.assignedTo;
    if (input.operation === "claim" && currentAssignee === input.actorId)
      throw new ApiError(
        409,
        "case_already_claimed",
        "该案件已由你领取，无需重复操作。",
      );
    if (
      input.operation === "claim" &&
      currentAssignee &&
      currentAssignee !== input.actorId
    )
      throw new ApiError(
        409,
        "case_already_assigned",
        "该案件已由其他工作人员处理。",
      );
    if (input.operation === "release" && !currentAssignee)
      throw new ApiError(
        409,
        "case_not_assigned",
        "该案件尚未分配，无需释放。",
      );
    if (
      input.operation === "assign" &&
      currentAssignee === input.assignedTo
    )
      throw new ApiError(
        409,
        "case_already_assigned",
        "该案件已经指派给所选工作人员。",
      );
    if (
      currentAssignee &&
      currentAssignee !== input.actorId &&
      !input.canAssignOthers
    )
      throw new ApiError(
        409,
        "case_already_assigned",
        "该案件已由其他工作人员处理。",
      );
    if (input.operation === "assign" && !input.canAssignOthers)
      throw new ApiError(403, "assign_forbidden", "当前角色不能指派其他处理人。");
    const nextAssignee =
      input.operation === "release"
        ? null
        : input.operation === "assign"
          ? input.assignedTo
          : input.actorId;
    if (input.operation === "assign" && !nextAssignee)
      throw new ApiError(400, "assignee_required", "请选择处理人。");
    if (input.operation === "assign") {
      const [assignee] = await tx
        .select({ id: staffAccounts.id })
        .from(staffAccounts)
        .where(
          and(
            eq(staffAccounts.id, nextAssignee!),
            eq(staffAccounts.status, "active"),
          ),
        )
        .limit(1);
      if (!assignee)
        throw new ApiError(
          400,
          "assignee_unavailable",
          "所选处理人没有有效的案件处理权限。",
        );
    }
    const noViolation = input.operation === "no_violation";
    const [updated] = await tx
      .update(moderationCases)
      .set({
        status: noViolation
          ? "no_violation"
          : input.operation === "claim" || input.operation === "assign"
            ? "in_review"
            : "open",
        assignedTo: null,
        assignedStaffId: noViolation ? input.actorId : nextAssignee,
        resolvedAt: noViolation ? now : null,
        updatedAt: now,
        version: sql`${moderationCases.version} + 1`,
      })
      .where(
        and(
          eq(moderationCases.id, item.id),
          eq(moderationCases.version, input.expectedVersion),
        ),
      )
      .returning();
    if (!updated)
      throw new ApiError(409, "version_conflict", "案件已被更新，请刷新后重试。");
    if (noViolation) {
      if (item.targetType === "post") {
        const [target] = await tx
          .select({
            auditStatus: posts.auditStatus,
            publicationState: posts.publicationState,
            visibility: posts.visibility,
            deletedAt: posts.deletedAt,
          })
          .from(posts)
          .where(eq(posts.id, item.targetId))
          .limit(1);
        if (target) {
          const discoverable =
            target.auditStatus === "approved" &&
            target.publicationState === "published" &&
            target.visibility === "public" &&
            !target.deletedAt;
          await tx
            .update(posts)
            .set({
              moderationRiskLevel: "LOW",
              moderationRiskScore: 0,
              moderationReasonCodes: [],
              moderationVisibility: target.deletedAt ? "removed" : "public",
              moderationEvaluatedAt: now,
              searchEligible: discoverable,
              recommendationEligible: discoverable,
              updatedAt: now,
            })
            .where(eq(posts.id, item.targetId));
        }
      } else if (item.targetType === "comment") {
        const [target] = await tx
          .select({ deletedAt: comments.deletedAt })
          .from(comments)
          .where(eq(comments.id, item.targetId))
          .limit(1);
        if (target) {
          await tx
            .update(comments)
            .set({
              moderationRiskLevel: "LOW",
              moderationRiskScore: 0,
              moderationReasonCodes: [],
              moderationVisibility: target.deletedAt ? "removed" : "public",
              moderationEvaluatedAt: now,
              updatedAt: now,
            })
            .where(eq(comments.id, item.targetId));
        }
      }
      await tx
        .update(reports)
        .set({
          status: "dismissed",
          handlingNote: "平台已完成核查，暂未发现违反社区规范的情况。",
          handledBy: null,
          handledByStaffId: input.actorId,
          resolvedAt: now,
          updatedAt: now,
        })
        .where(eq(reports.caseId, item.id));
      const reporters = await tx
        .select({ reporterId: reports.reporterId })
        .from(reports)
        .where(eq(reports.caseId, item.id));
      if (reporters.length) {
        await tx
          .insert(notifications)
          .values(
            [...new Set(reporters.map((row) => row.reporterId))].map((recipientId) => ({
              recipientId,
              actorId: null,
              category: "system",
              eventKey: `report-dismissed:${item.id}:${recipientId}`,
              entityType: "report_case",
              entityId: item.id,
              title: "举报核查已完成",
              body: "平台已完成核查，暂未发现违反社区规范的情况。",
            })),
          )
          .onConflictDoNothing();
      }
    } else {
      await tx
        .update(reports)
        .set({
          status:
            input.operation === "claim" || input.operation === "assign"
              ? "in_review"
              : "received",
          updatedAt: now,
        })
        .where(eq(reports.caseId, item.id));
    }
    await tx.insert(moderationAuditLogs).values({
      caseId: item.id,
      actorStaffId: input.actorId,
      eventType: input.operation,
      entityType: "moderation_case",
      entityId: item.id,
      detail: {
        from: item.status,
        to: updated.status,
        assignedTo: updated.assignedStaffId ?? updated.assignedTo,
        ...(noViolation && ["post", "comment"].includes(item.targetType)
          ? {
              automatedRiskCleared: true,
              priorRiskPreservedInEvaluationHistory: true,
            }
          : {}),
      },
      note: input.note ?? "",
    });
    return updated;
  });
}

async function restoreContentTargetForAction(
  tx: ModerationTransaction,
  action: typeof moderationActions.$inferSelect,
) {
  const postTarget = action.targetType === "post";
  let postId: string;
  if (postTarget) {
    const [post] = await tx.select({ id: posts.id }).from(posts).where(eq(posts.id, action.targetId)).for("update").limit(1);
    if (!post) return false;
    postId = post.id;
  } else {
    const comment = await lockModeratedComment(tx, action.targetId);
    postId = comment.postId;
  }
  const [targetPost] = await tx.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!targetPost) return false;
  const affectedComments = postTarget
    ? await tx.select().from(comments).where(eq(comments.postId, postId)).orderBy(asc(comments.id)).for("update")
    : await tx.select().from(comments).where(eq(comments.id, action.targetId)).limit(1);
  const affectedCommentIds = affectedComments.map((row) => row.id);
  const relatedActions = await tx.select().from(moderationActions).where(and(
    eq(moderationActions.targetType, "post"), eq(moderationActions.targetId, postId),
    inArray(moderationActions.actionType, ["content_hide", "content_remove"]),
  ));
  for (let offset = 0; offset < affectedCommentIds.length; offset += 500) {
    relatedActions.push(...await tx.select().from(moderationActions).where(and(
      eq(moderationActions.targetType, "comment"),
      inArray(moderationActions.targetId, affectedCommentIds.slice(offset, offset + 500)),
      inArray(moderationActions.actionType, ["content_hide", "content_remove"]),
    )));
  }
  const now = new Date();
  const otherActive = relatedActions.filter((row) => row.id !== action.id && row.status === "active" &&
    (!row.expiresAt || row.expiresAt > now));
  const sameTarget = otherActive.filter((row) => row.targetType === action.targetType && row.targetId === action.targetId);
  const hasHide = sameTarget.some((row) => row.actionType === "content_hide");
  const hasRemove = sameTarget.some((row) => row.actionType === "content_remove");
  const auditStatus = asAuditStatus(action.previousState.auditStatus);
  const visibility = asModerationVisibility(action.previousState.moderationVisibility);
  const removalMarker = typeof action.previousState.moderationRemovedAt === "string" &&
    !Number.isNaN(Date.parse(action.previousState.moderationRemovedAt))
    ? action.previousState.moderationRemovedAt : null;
  let restored = false;
  const source = postTarget ? targetPost : affectedComments[0];
  if (source && !hasRemove && auditStatus && visibility) {
    let mayChange = false;
    if (action.actionType === "content_hide") {
      mayChange = !hasHide && !source.deletedAt && source.auditStatus === "hidden" && source.moderationVisibility === "limited";
    } else if (action.actionType === "content_remove" && removalMarker) {
      const [match] = postTarget
        ? await tx.select({ matches: sql<boolean>`${posts.deletedAt} = ${removalMarker}::timestamptz` }).from(posts).where(eq(posts.id, action.targetId))
        : await tx.select({ matches: sql<boolean>`${comments.deletedAt} = ${removalMarker}::timestamptz` }).from(comments).where(eq(comments.id, action.targetId));
      mayChange = Boolean(match?.matches);
    }
    if (mayChange) {
      const now = new Date();
      const nextAudit = hasHide ? "hidden" : auditStatus;
      const nextVisibility = hasHide ? "limited" : visibility;
      if (postTarget) {
        await tx.update(posts).set({
          ...(action.actionType === "content_remove" ? { deletedAt: null } : {}),
          auditStatus: nextAudit, moderationVisibility: nextVisibility,
          searchEligible: hasHide ? false : restoredDiscoveryEligibility(action.previousState, "searchEligible", auditStatus),
          recommendationEligible: hasHide ? false : restoredDiscoveryEligibility(action.previousState, "recommendationEligible", auditStatus),
          updatedAt: now,
        }).where(eq(posts.id, action.targetId));
      } else {
        await tx.update(comments).set({
          ...(action.actionType === "content_remove" ? { deletedAt: null } : {}),
          auditStatus: nextAudit, moderationVisibility: nextVisibility, updatedAt: now,
        }).where(eq(comments.id, action.targetId));
      }
      restored = !hasHide;
    }
  }

  // Only actions written by the new protocol identify the exact facts they
  // revoked. Legacy timestamps alone are ambiguous and must not be restored.
  const records: ModeratedContributionRevocation[] = [];
  for (const prior of relatedActions) {
    const values = prior.previousState.moderationContributionRevocations;
    if (!Array.isArray(values)) continue;
    for (const value of values) {
      if (!value || typeof value !== "object") continue;
      const item = value as Record<string, unknown>;
      if (typeof item.id !== "string" || typeof item.revokedAt !== "string" ||
          Number.isNaN(Date.parse(item.revokedAt)) || item.actionId !== prior.id ||
          !Array.isArray(item.growthIds) || !item.growthIds.every((id) => typeof id === "string")) continue;
      records.push({ id: item.id, revokedAt: item.revokedAt, actionId: prior.id, growthIds: item.growthIds as string[] });
    }
  }
  const [currentPost] = await tx.select().from(posts).where(eq(posts.id, postId)).limit(1);
  const currentComments = postTarget ? affectedComments : affectedCommentIds.length
    ? await tx.select().from(comments).where(eq(comments.id, affectedCommentIds[0])).limit(1) : [];
  const parentRestricted = otherActive.some((row) => row.targetType === "post" && row.targetId === postId);
  const parentEligible = currentPost && !parentRestricted && !currentPost.deletedAt &&
    currentPost.auditStatus === "approved" && currentPost.moderationVisibility === "public" && currentPost.publicationState === "published";
  const restrictedComments = new Set(otherActive.filter((row) => row.targetType === "comment").map((row) => row.targetId));
  const eligibleComments = new Set(currentComments.filter((row) => !row.deletedAt && row.auditStatus === "approved" &&
    row.moderationVisibility === "public" && !restrictedComments.has(row.id))
    .map((row) => row.id));
  const eligibleEventIds = new Set<string>();
  if (parentEligible) {
    const ids = [...new Set(records.map((row) => row.id))];
    for (let offset = 0; offset < ids.length; offset += 500) {
      const events = await tx.select({ id: circleContributionEvents.id, entityType: circleContributionEvents.entityType, entityId: circleContributionEvents.entityId })
        .from(circleContributionEvents).where(inArray(circleContributionEvents.id, ids.slice(offset, offset + 500)));
      for (const event of events.filter((event) =>
        (event.entityType === "post" && event.entityId === postId && postTarget) ||
        (event.entityType === "comment" && event.entityId && eligibleComments.has(event.entityId))))
        eligibleEventIds.add(event.id);
    }
  }
  const allowedRecords = records.filter((record) => eligibleEventIds.has(record.id));
  const markerOwners = new Map<string, Set<string>>();
  for (const record of allowedRecords) {
    const key = `${record.id}:${record.revokedAt}`;
    const owners = markerOwners.get(key) ?? new Set<string>();
    owners.add(record.actionId);
    markerOwners.set(key, owners);
  }
  // If two actions ever recorded the same timestamp for the same event,
  // the circle row cannot prove which one last revoked it.
  const unambiguous = allowedRecords.filter((record) => markerOwners.get(`${record.id}:${record.revokedAt}`)?.size === 1);
  const restoredUsers = await restoreModeratedCircleContributions(tx, unambiguous);
  await enqueueContentReconciliation(tx, [...new Set([
    ...(postTarget ? [targetPost.authorId] : []), ...affectedComments.map((row) => row.authorId), ...restoredUsers,
  ])].map((subjectId) => ({ kind: "user" as const, subjectId })));
  return restored;
}

async function restoreTargetForAction(
  tx: Parameters<Parameters<ReturnType<typeof getDatabase>["transaction"]>[0]>[0],
  action: typeof moderationActions.$inferSelect,
) {
  if ((action.actionType === "content_hide" || action.actionType === "content_remove") &&
      (action.targetType === "post" || action.targetType === "comment"))
    return restoreContentTargetForAction(tx, action);
  const now = new Date();
  const [blockingAction] = await tx
    .select({ id: moderationActions.id })
    .from(moderationActions)
    .where(
      and(
        ne(moderationActions.id, action.id),
        eq(moderationActions.targetType, action.targetType),
        eq(moderationActions.targetId, action.targetId),
        eq(moderationActions.status, "active"),
        eq(moderationActions.actionType, action.actionType),
        or(
          isNull(moderationActions.expiresAt),
          gt(moderationActions.expiresAt, now),
        ),
      ),
    )
    .limit(1);
  if (blockingAction) return false;
  let restoredId: string | undefined;
  if (action.actionType === "content_hide") {
    const auditStatus = asAuditStatus(action.previousState.auditStatus);
    if (!auditStatus) return false;
    if (action.targetType === "post") {
      const moderationVisibility =
        asModerationVisibility(action.previousState.moderationVisibility) ??
        (auditStatus === "approved" ? "public" : "limited");
      const [restored] = await tx
        .update(posts)
        .set({
          auditStatus,
          moderationVisibility,
          searchEligible: restoredDiscoveryEligibility(
            action.previousState,
            "searchEligible",
            auditStatus,
          ),
          recommendationEligible: restoredDiscoveryEligibility(
            action.previousState,
            "recommendationEligible",
            auditStatus,
          ),
          updatedAt: now,
        })
        .where(eq(posts.id, action.targetId))
        .returning({ id: posts.id });
      restoredId = restored?.id;
    } else if (action.targetType === "comment") {
      const [restored] = await tx
        .update(comments)
        .set({
          auditStatus,
          moderationVisibility:
            asModerationVisibility(action.previousState.moderationVisibility) ??
            (auditStatus === "approved" ? "public" : "limited"),
          updatedAt: now,
        })
        .where(eq(comments.id, action.targetId))
        .returning({ id: comments.id });
      restoredId = restored?.id;
    } else if (action.targetType === "message") {
      const [restored] = await tx
        .update(messages)
        .set({ auditStatus })
        .where(eq(messages.id, action.targetId))
        .returning({ id: messages.id });
      restoredId = restored?.id;
    }
  } else if (action.actionType === "content_remove") {
    if (action.previousState.deletedAt !== null) return false;
    if (action.targetType === "post") {
      const auditStatus =
        asAuditStatus(action.previousState.auditStatus) ?? "approved";
      const [restored] = await tx
        .update(posts)
        .set({
          deletedAt: null,
          auditStatus,
          moderationVisibility:
            asModerationVisibility(action.previousState.moderationVisibility) ??
            "public",
          searchEligible: restoredDiscoveryEligibility(
            action.previousState,
            "searchEligible",
            auditStatus,
          ),
          recommendationEligible: restoredDiscoveryEligibility(
            action.previousState,
            "recommendationEligible",
            auditStatus,
          ),
          updatedAt: now,
        })
        .where(eq(posts.id, action.targetId))
        .returning({ id: posts.id });
      restoredId = restored?.id;
    } else if (action.targetType === "comment") {
      const auditStatus =
        asAuditStatus(action.previousState.auditStatus) ?? "approved";
      const [restored] = await tx
        .update(comments)
        .set({
          deletedAt: null,
          auditStatus,
          moderationVisibility:
            asModerationVisibility(action.previousState.moderationVisibility) ??
            "public",
          updatedAt: now,
        })
        .where(eq(comments.id, action.targetId))
        .returning({ id: comments.id });
      restoredId = restored?.id;
    }
  } else if (action.actionType === "circle_freeze") {
    const auditStatus = asAuditStatus(action.previousState.auditStatus);
    if (!auditStatus) return false;
    const [restored] = await tx
      .update(circles)
      .set({ auditStatus, updatedAt: now })
      .where(eq(circles.id, action.targetId))
      .returning({ id: circles.id });
    restoredId = restored?.id;
  } else if (action.actionType === "organization_freeze") {
    const organizationStatus = action.previousState.organizationStatus;
    if (
      organizationStatus !== "pending" &&
      organizationStatus !== "active" &&
      organizationStatus !== "suspended" &&
      organizationStatus !== "revoked"
    )
      return false;
    const [restored] = await tx
      .update(organizations)
      .set({ status: organizationStatus, updatedAt: now })
      .where(eq(organizations.id, action.targetId))
      .returning({ id: organizations.id });
    restoredId = restored?.id;
  }
  return Boolean(restoredId);
}

type RevokeModerationActionInput = {
  actionId: string;
  actorId: string;
  reason: string;
  eventType?: "action_revoked" | "appeal_overturned" | "appeal_adjusted";
  appealId?: string;
  notifySubject?: boolean;
};

async function revokeModerationActionInTransaction(
  tx: ModerationTransaction,
  input: RevokeModerationActionInput,
) {
  const now = new Date();
    const [action] = await tx
      .select()
      .from(moderationActions)
      .where(eq(moderationActions.id, input.actionId))
      .limit(1);
    if (!action) throw new ApiError(404, "not_found", "治理处置不存在。");
    if (action.status !== "active") return toModerationActionViewModel(action);
    const restored = await restoreTargetForAction(tx, action);
    const [updated] = await tx
      .update(moderationActions)
      .set({
        status: "revoked",
        revokedBy: null,
        revokedByStaffId: input.actorId,
        revokedAt: now,
        revokeReason: input.reason,
        updatedAt: now,
      })
      .where(and(eq(moderationActions.id, action.id), eq(moderationActions.status, "active")))
      .returning();
    if (!updated) throw new ApiError(409, "action_conflict", "处置状态已变化，请刷新后重试。");
    if (action.subjectUserId && input.notifySubject !== false) {
      await tx
        .insert(notifications)
        .values({
          recipientId: action.subjectUserId,
          actorId: null,
          category: "system",
          presentation: "important",
          eventKey: `moderation-revoked:${action.id}`,
          entityType: "moderation_action",
          entityId: action.id,
          title: restoredContentNotificationTitle(
            action.targetType,
            action.actionType,
          ),
          body: input.reason,
        })
        .onConflictDoNothing();
    }
    await tx.insert(moderationAuditLogs).values({
      caseId: action.caseId,
      actionId: action.id,
      appealId: input.appealId,
      actorStaffId: input.actorId,
      eventType: input.eventType ?? "action_revoked",
      entityType: "moderation_action",
      entityId: action.id,
      detail: { restored },
      note: input.reason,
    });
    return toModerationActionViewModel(updated);
}

export async function revokeModerationAction(
  input: RevokeModerationActionInput,
) {
  const result = await getDatabase().transaction((tx) =>
    revokeModerationActionInTransaction(tx, input),
  );
  if (result.subjectUserId && ["content_hide", "content_remove"].includes(result.actionType)) {
    try { await processContentReconciliation({ kind: "user", subjectId: result.subjectUserId }); }
    catch { /* The committed job remains available for retry. */ }
  }
  return result;
}

export async function submitModerationAppeal(input: {
  actionId: string;
  appellantId: string;
  statement: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  const [existing] = await db
    .select({ appeal: moderationAppeals, action: moderationActions })
    .from(moderationAppeals)
    .innerJoin(moderationActions, eq(moderationActions.id, moderationAppeals.actionId))
    .where(eq(moderationAppeals.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing) return toAppealViewModel(existing.appeal, existing.action);
  const [action] = await db
    .select()
    .from(moderationActions)
    .where(eq(moderationActions.id, input.actionId))
    .limit(1);
  if (!action) throw new ApiError(404, "not_found", "平台处置不存在。");
  if (action.subjectUserId !== input.appellantId)
    throw new ApiError(403, "appeal_forbidden", "你不能申诉这项处置。");
  const [priorAppeal] = await db
    .select({ id: moderationAppeals.id })
    .from(moderationAppeals)
    .where(
      and(
        eq(moderationAppeals.actionId, action.id),
        eq(moderationAppeals.appellantId, input.appellantId),
      ),
    )
    .limit(1);
  if (priorAppeal)
    throw new ApiError(409, "appeal_already_submitted", "该处罚已经提交过申诉。");
  const view = toModerationActionViewModel(action);
  if (!view.appealEligible)
    throw new ApiError(409, "appeal_unavailable", "该处置不支持申诉或已超过申诉期限。");
  return db.transaction(async (tx) => {
    const [appeal] = await tx
      .insert(moderationAppeals)
      .values({
        actionId: action.id,
        appellantId: input.appellantId,
        statement: input.statement,
        idempotencyKey: input.idempotencyKey,
      })
      .onConflictDoNothing()
      .returning();
    if (!appeal)
      throw new ApiError(409, "appeal_already_submitted", "该处罚已经提交过申诉。");
    await tx.insert(moderationAuditLogs).values({
      caseId: action.caseId,
      actionId: action.id,
      appealId: appeal.id,
      actorId: input.appellantId,
      eventType: "appeal_submitted",
      entityType: "moderation_appeal",
      entityId: appeal.id,
      detail: {},
    });
    return toAppealViewModel(appeal, action);
  });
}

const ADJUSTMENT_MATRIX: Record<ModerationActionType, ModerationActionType[]> = {
  content_hide: [],
  content_remove: ["content_hide"],
  user_warning: [],
  posting_restrict: ["posting_restrict", "user_warning"],
  dm_restrict: ["dm_restrict", "user_warning"],
  account_suspend: ["account_suspend", "posting_restrict", "dm_restrict", "user_warning"],
  circle_freeze: [],
  organization_freeze: [],
};

export function getAllowedAppealAdjustments(
  actionType: ModerationActionType,
) {
  return ADJUSTMENT_MATRIX[actionType];
}

export async function decideModerationAppeal(input: {
  appealId: string;
  reviewerId: string;
  reviewerRole: StaffAccountRole;
  decision: "upheld" | "adjusted" | "overturned";
  decisionNote: string;
  replacementActionType?: ModerationActionType;
  replacementExpiresAt?: Date | null;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  const result = await db.transaction(async (tx) => {
  const [row] = await tx
    .select({ appeal: moderationAppeals, action: moderationActions })
    .from(moderationAppeals)
    .innerJoin(moderationActions, eq(moderationActions.id, moderationAppeals.actionId))
    .where(eq(moderationAppeals.id, input.appealId))
    .limit(1);
  if (!row) throw new ApiError(404, "not_found", "申诉记录不存在。");
  if (!inArrayValue(row.appeal.status, ["submitted", "in_review"]))
    throw new ApiError(409, "appeal_decided", "该申诉已经完成复核。");
  if ((row.action.createdByStaffId ?? row.action.createdBy) === input.reviewerId) {
    if (input.reviewerRole === "reviewer") {
      throw new ApiError(
        409,
        "independent_review_required",
        "审核员不能复核自己作出的处罚，请交由其他工作人员处理。",
      );
    }
    const [{ total }] = await tx
      .select({ total: count() })
      .from(staffAccounts)
      .where(
        and(
          eq(staffAccounts.role, "owner"),
          eq(staffAccounts.status, "active"),
          ne(staffAccounts.id, input.reviewerId),
        ),
      );
    if (Number(total) > 0)
      throw new ApiError(409, "independent_review_required", "请由另一位管理员完成申诉复核。");
    if (input.decisionNote.trim().length < 20)
      throw new ApiError(400, "override_note_required", "单管理员复核时请填写至少 20 字的复核说明。");
  }
  if (input.decision === "adjusted") {
    if (!input.replacementActionType)
      throw new ApiError(400, "replacement_required", "请选择调整后的处置。");
    if (!ADJUSTMENT_MATRIX[row.action.actionType].includes(input.replacementActionType))
      throw new ApiError(400, "invalid_adjustment", "调整只能缩短期限或降低处置等级。");
    if (
      input.replacementActionType === row.action.actionType &&
      (!input.replacementExpiresAt ||
        (row.action.expiresAt && input.replacementExpiresAt >= row.action.expiresAt))
    )
      throw new ApiError(400, "invalid_adjustment", "调整后的期限必须短于原处置。");
  }

  if (input.decision === "overturned") {
    await revokeModerationActionInTransaction(tx, {
      actionId: row.action.id,
      actorId: input.reviewerId,
      reason: input.decisionNote,
      eventType: "appeal_overturned",
      appealId: row.appeal.id,
      notifySubject: false,
    });
  } else if (input.decision === "adjusted") {
    await revokeModerationActionInTransaction(tx, {
      actionId: row.action.id,
      actorId: input.reviewerId,
      reason: input.decisionNote,
      eventType: "appeal_adjusted",
      appealId: row.appeal.id,
      notifySubject: false,
    });
    const [caseRow] = row.action.caseId
      ? await tx.select().from(moderationCases).where(eq(moderationCases.id, row.action.caseId)).limit(1)
      : [];
    if (!caseRow) throw new ApiError(409, "case_missing", "原治理案件不存在，无法调整处置。");
    await tx.update(moderationCases).set({ status: "in_review", resolvedAt: null, version: sql`${moderationCases.version} + 1`, updatedAt: new Date() }).where(eq(moderationCases.id, caseRow.id));
    const [fresh] = await tx.select().from(moderationCases).where(eq(moderationCases.id, caseRow.id)).limit(1);
    await applyModerationActionInTransaction(tx, {
      caseId: caseRow.id,
      expectedVersion: fresh.version,
      actionType: input.replacementActionType!,
      reasonCode: row.action.reasonCode as ModerationReasonCode,
      userMessage: input.decisionNote,
      internalNote: `申诉调整：${input.decisionNote}`,
      expiresAt: input.replacementExpiresAt ?? null,
      actorId: input.reviewerId,
      actorRole: input.reviewerRole,
      canOverrideAssignment: true,
      idempotencyKey: input.idempotencyKey,
      supersedesActionId: row.action.id,
      notifySubject: false,
    });
  }

  const now = new Date();
  const [appeal] = await tx
    .update(moderationAppeals)
    .set({
      status: input.decision,
      reviewerId: null,
      reviewerStaffId: input.reviewerId,
      decisionNote: input.decisionNote,
      decidedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(moderationAppeals.id, row.appeal.id),
        inArray(moderationAppeals.status, ["submitted", "in_review"]),
      ),
    )
    .returning();
  if (!appeal) throw new ApiError(409, "appeal_conflict", "申诉状态已变化，请刷新后重试。");
  await tx
    .insert(notifications)
    .values({
      recipientId: appeal.appellantId,
      actorId: null,
      category: "system",
      eventKey: `appeal-decision:${appeal.id}`,
      entityType: "moderation_appeal",
      entityId: appeal.id,
      title:
        input.decision === "overturned"
          ? restoredContentNotificationTitle(
              row.action.targetType,
              row.action.actionType,
            )
          : input.decision === "adjusted"
            ? "平台处置已调整"
            : "申诉复核已完成",
      body: input.decisionNote,
    })
    .onConflictDoNothing();
  await tx.insert(moderationAuditLogs).values({
    caseId: row.action.caseId,
    actionId: row.action.id,
    appealId: appeal.id,
    actorStaffId: input.reviewerId,
    eventType: `appeal_${input.decision}`,
    entityType: "moderation_appeal",
    entityId: appeal.id,
    detail: { decision: input.decision },
    note: input.decisionNote,
  });
  return toAppealViewModel(appeal, row.action);
  });
  if (
    result.action.subjectUserId &&
    input.decision !== "upheld" &&
    ["content_hide", "content_remove"].includes(result.action.actionType)
  ) {
    try { await processContentReconciliation({ kind: "user", subjectId: result.action.subjectUserId }); }
    catch { /* The committed job remains available for retry. */ }
  }
  return result;
}

function inArrayValue<T>(value: T, values: readonly T[]) {
  return values.includes(value);
}
