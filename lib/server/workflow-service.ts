/**
 * Buddy / errand collaboration workflow (RC 2.2 confirmed).
 *
 * Product form: the backend is a 1:1 handoff between owner and participant
 * (workflow_records has a single participant_id). The two parties talk over
 * an auto-created 1:1 conversation. The App's 'multi-person squad' UI is a
 * local mock; the backend does NOT support multi-person collaboration yet.
 * If a real squad is needed later, add a workflow_participants join table -
 * do NOT keep fake multi-person buttons before that exists.
 *
 * Flow: POST /api/workflows (create) -> participant POST /api/workflows/[id]/actions
 * {action:'accept'} -> submit_completion -> owner confirm / cancel.
 */

import {
  and,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { recordBadgeEvent } from "@/lib/server/badge-engine";
import { recordWorkflowCompletionGrowth } from "@/lib/server/growth";
import { getDatabase, type DatabaseTransaction } from "@/lib/server/db/client";
import { findPost } from "@/lib/server/data/posts";
import {
  blocks,
  conversationMembers,
  conversations,
  follows,
  notifications,
  posts,
  profiles,
  reviews,
  workflowConfirmations,
  workflowEvents,
  workflowRecords,
} from "@/lib/server/db/schema";
import { sendWorkflowTaskUpdate } from "@/lib/server/workflow-messaging";
import { assertUsersNotBlocked } from "@/lib/server/messaging-permissions";
import { assertModerationCapability } from "@/lib/server/moderation-service";
import { acceptCampusRealLifeApplication } from "@/lib/server/campus-real-life-workflow";
import { workflowVisiblePhase } from "@/lib/workflow-view-model";
import {
  getAvailableWorkflowActions,
  isTerminalWorkflowStage,
  resolveWorkflowTransition,
  workflowStageStatus,
  type LostWorkflowKind,
  type WorkflowActionName,
  type WorkflowRole,
  type WorkflowStage,
  type WorkflowType,
} from "@/lib/workflow-state-machine";

type WorkflowDetails = {
  preferredTime?: string;
  note?: string;
  lostKind?: LostWorkflowKind;
  verification?: string;
};

type CreateWorkflowInput = {
  viewerId: string;
  viewerNickname: string;
  postId: string;
  type: WorkflowType;
  details?: WorkflowDetails;
  idempotencyKey: string;
};

type ActWorkflowInput = {
  viewerId: string;
  viewerNickname: string;
  workflowId: string;
  action: WorkflowActionName;
  reason?: string;
  idempotencyKey: string;
};

const ACTIVE_STATUSES = ["pending", "active", "awaiting_confirmation"] as const;

/** Recheck findPost's access rules on the current transaction after locking the post. */
export async function assertWorkflowPostVisible(
  tx: DatabaseTransaction,
  post: typeof posts.$inferSelect,
  viewerId: string,
) {
  const unavailable = () => new ApiError(404, "not_found", "内容不存在或不可见。");
  if (post.deletedAt) throw unavailable();
  if (post.authorId === viewerId) return;
  if (
    post.moderationVisibility !== "public" ||
    (post.auditStatus !== "approved" &&
      !(post.auditStatus === "pending" && post.moderationRiskLevel === "LOW")) ||
    post.publicationState !== "published" ||
    post.visibility === "private"
  ) throw unavailable();

  const [blocked] = await tx.select({ blockerId: blocks.blockerId }).from(blocks).where(or(
    and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, post.authorId)),
    and(eq(blocks.blockerId, post.authorId), eq(blocks.blockedId, viewerId)),
  )).limit(1);
  if (blocked) throw unavailable();
  if (post.visibility === "followers") {
    const [relationship] = await tx.select({ followerId: follows.followerId }).from(follows).where(and(
      eq(follows.followerId, viewerId), eq(follows.followedId, post.authorId),
    )).limit(1);
    if (!relationship) throw unavailable();
  }
}

function isUniqueViolation(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  return candidate.code === "23505" || candidate.cause?.code === "23505";
}

function isConcurrencyConflict(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  const code = candidate.code ?? candidate.cause?.code;
  return code === "40P01" || code === "40001";
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function numberValue(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function workflowDueAt(featureData: Record<string, unknown>) {
  const candidate =
    stringValue(featureData.deadline) ||
    stringValue(featureData.endsAt) ||
    stringValue(featureData.expiresAt) ||
    stringValue(featureData.startsAt);
  if (!candidate) return null;
  const timestamp = Date.parse(candidate);
  return Number.isNaN(timestamp) ? null : new Date(timestamp);
}

function workflowPlace(type: WorkflowType, featureData: Record<string, unknown>) {
  if (type === "errand") {
    const location = stringValue(featureData.location);
    if (location) return location;
    return [stringValue(featureData.start), stringValue(featureData.end)]
      .filter(Boolean)
      .join(" → ");
  }
  if (type === "skills") {
    return stringValue(featureData.serviceMode) || stringValue(featureData.availableTime);
  }
  return stringValue(featureData.location);
}

function initialStage(type: WorkflowType): WorkflowStage {
  if (type === "market") return "intent_pending";
  if (type === "errand") return "request_pending";
  if (type === "skills") return "request_pending";
  if (type === "buddy") return "request_pending";
  return "submitted";
}

function actionTitle(type: WorkflowType, action: string) {
  const labels: Record<string, string> = {
    "market:create": "有同学向你的闲置发起了购买意向",
    "market:accept": "卖家已为你预留商品",
    "market:reject": "卖家未接受本次购买意向",
    "market:handoff": "卖家已标记线下交付",
    "market:confirm": "买家已确认收货",
    "errand:create": "有同学响应了你的校园互助需求",
    "errand:accept": "发起人已接受你的响应",
    "errand:reject": "发起人未接受本次响应",
    "errand:submit_completion": "跑腿员已提交完成",
    "errand:confirm": "发布者已确认跑腿完成",
    "skills:create": "有同学提交了技能预约",
    "skills:accept": "服务者已接受你的预约",
    "skills:reject": "服务者未接受本次预约",
    "skills:submit_completion": "服务者已提交完成",
    "skills:confirm": "预约者已确认服务完成",
    "buddy:create": "有同学申请加入你的搭子活动",
    "buddy:accept": "发起人已接受你的搭子申请",
    "buddy:reject": "发起人未接受本次搭子申请",
    "buddy:end": "发起人已结束本次搭子活动",
    "buddy:confirm": "成员已确认参加本次活动",
    "buddy:decline": "成员标记未参加本次活动",
    "lost:create": "收到新的失物线索或认领申请",
    "lost:accept": "发布者已采纳你的信息",
    "lost:reject": "发布者未采纳本次信息",
    "lost:handoff": "发布者已标记完成物品交接",
    "lost:confirm": "对方已确认领取物品",
    "lost:confirm_clue": "发布者已通过线索找回物品",
  };
  return labels[`${type}:${action}`] ?? "协作状态已更新";
}

function taskStatus(type: WorkflowType, stage: WorkflowStage) {
  const labels: Partial<Record<WorkflowStage, string>> = {
    intent_pending: "购买意向 · 待卖家处理",
    reserved: "已预留 · 等待线下交付",
    handoff_pending: type === "lost" ? "已交还 · 待确认领取" : "已交付 · 待确认",
    accepted: type === "errand" ? "已接单 · 进行中" : "已采纳 · 核对中",
    completion_submitted: "已提交完成 · 待确认",
    request_pending:
      type === "errand"
        ? "互助响应 · 待发起人处理"
        : type === "buddy"
          ? "搭子申请 · 待发起人处理"
          : "预约申请 · 待服务者处理",
    scheduled: "预约已接受 · 进行中",
    joined: "已加入 · 小队沟通中",
    confirmation_pending: "活动已结束 · 待成员确认",
    submitted: "已提交 · 待发布者核对",
    completed: "双方已确认完成",
    cancelled: "协作已取消",
    rejected: "申请未被接受",
    declined: "成员标记未参加",
  };
  return labels[stage] ?? "协作进行中";
}

async function findIdempotentWorkflow(idempotencyKey: string, viewerId: string) {
  const [row] = await getDatabase()
    .select({ workflow: workflowRecords })
    .from(workflowEvents)
    .innerJoin(workflowRecords, eq(workflowRecords.id, workflowEvents.workflowId))
    .where(
      and(
        eq(workflowEvents.idempotencyKey, idempotencyKey),
        or(
          eq(workflowRecords.ownerId, viewerId),
          eq(workflowRecords.participantId, viewerId),
        ),
      ),
    )
    .limit(1);
  return row?.workflow ?? null;
}

async function attachConversationAndTask(input: {
  workflow: typeof workflowRecords.$inferSelect;
  postTitle: string;
  postFeatureData: Record<string, unknown>;
  actorId: string;
  recipientId: string;
  idempotencyKey: string;
  sharedConversation?: boolean;
}) {
  const result = await sendWorkflowTaskUpdate({
    senderId: input.actorId,
    recipientId: input.recipientId,
    conversationId: input.workflow.conversationId,
    idempotencyKey: `workflow-message:${input.idempotencyKey}`,
    task: {
      taskId: input.workflow.entityId,
      workflowId: input.sharedConversation ? undefined : input.workflow.id,
      taskType: input.workflow.entityType as WorkflowType,
      title: input.postTitle,
      status: taskStatus(
        input.workflow.entityType as WorkflowType,
        input.workflow.stage as WorkflowStage,
      ),
      stage: input.workflow.stage,
      visiblePhase: workflowVisiblePhase(input.workflow.status),
      nextStep: taskStatus(
        input.workflow.entityType as WorkflowType,
        input.workflow.stage as WorkflowStage,
      ),
      place: workflowPlace(
        input.workflow.entityType as WorkflowType,
        input.postFeatureData,
      ),
      dueAt:
        input.workflow.dueAt?.toISOString() ??
        stringValue(input.postFeatureData.deadline) ??
        null,
      href: input.sharedConversation
        ? "/me/tasks"
        : `/me/tasks?workflow=${input.workflow.id}`,
    },
  });
  if (!input.workflow.conversationId && result.conversationId) {
    const [updated] = await getDatabase()
      .update(workflowRecords)
      .set({ conversationId: result.conversationId, updatedAt: new Date() })
      .where(eq(workflowRecords.id, input.workflow.id))
      .returning();
    return updated ?? { ...input.workflow, conversationId: result.conversationId };
  }
  return input.workflow;
}

async function recordCompletionBadge(workflow: typeof workflowRecords.$inferSelect) {
  if (!workflow.participantId) return;
  const type = workflow.entityType as WorkflowType;
  const recipients =
    type === "skills"
      ? [workflow.ownerId]
      : type === "errand" || type === "lost"
        ? [workflow.participantId]
        : [workflow.ownerId, workflow.participantId];
  for (const userId of recipients) {
    await recordBadgeEvent({
      userId,
      eventKey: `workflow:${workflow.id}:${type}:completed:${userId}`,
      metricKey: `${type}_completed`,
      entityType: "workflow",
      entityId: workflow.id,
    });
  }
  for (const userId of [workflow.ownerId, workflow.participantId]) {
    if (userId)
      await recordWorkflowCompletionGrowth(userId, workflow.id);
  }
}

async function finishWorkflowAction(
  input: ActWorkflowInput,
  result: {
    workflow: typeof workflowRecords.$inferSelect;
    post: typeof posts.$inferSelect;
    recipientId: string | null;
  },
) {
  const campusRealLife =
    result.workflow.entityType === "errand" || result.workflow.entityType === "buddy";
  const shouldAttachConversation = Boolean(
    result.recipientId &&
      (!campusRealLife || input.action === "accept" || result.workflow.conversationId),
  );
  const withConversation = shouldAttachConversation && result.recipientId
    ? await attachConversationAndTask({
        workflow: result.workflow,
        postTitle: result.post.title,
        postFeatureData: result.post.featureData,
        actorId: input.viewerId,
        recipientId: result.recipientId,
        idempotencyKey: input.idempotencyKey,
        sharedConversation:
          result.workflow.entityType === "buddy" &&
          Boolean(result.workflow.conversationId),
      })
    : result.workflow;
  if (withConversation.status === "completed") await recordCompletionBadge(withConversation);
  return withConversation;
}

async function finishBuddyWorkflowActions(
  input: ActWorkflowInput,
  result: { rows: Array<typeof workflowRecords.$inferSelect>; post: typeof posts.$inferSelect },
) {
  const seen = new Set<string>();
  for (const workflow of result.rows) {
    if (!workflow.participantId) continue;
    const conversationKey = workflow.conversationId ?? `dm:${workflow.participantId}`;
    if (seen.has(conversationKey)) continue;
    seen.add(conversationKey);
    await attachConversationAndTask({
      workflow,
      postTitle: result.post.title,
      postFeatureData: result.post.featureData,
      actorId: input.viewerId,
      recipientId: workflow.participantId,
      idempotencyKey: `${input.idempotencyKey}:${conversationKey}`,
      sharedConversation:
        Boolean(workflow.conversationId) &&
        result.rows.filter((item) => item.conversationId === workflow.conversationId).length > 1,
    });
  }
  return result.rows[0] ?? null;
}

async function replayWorkflowActionEffects(
  input: ActWorkflowInput,
  workflow: typeof workflowRecords.$inferSelect,
) {
  const db = getDatabase();
  // Only the original actor/action can resume effects for this committed event.
  const [event] = await db.select({ id: workflowEvents.id }).from(workflowEvents).where(and(
    eq(workflowEvents.idempotencyKey, input.idempotencyKey),
    eq(workflowEvents.workflowId, input.workflowId),
    eq(workflowEvents.actorId, input.viewerId),
    eq(workflowEvents.action, input.action),
  )).limit(1);
  if (!event) return workflow;
  if (input.action === "accept" && workflow.participantId) {
    await Promise.all([
      assertUsersNotBlocked(workflow.ownerId, workflow.participantId),
      assertModerationCapability(workflow.ownerId, "message.send"),
      assertModerationCapability(workflow.participantId, "message.send"),
    ]);
  }
  const [post] = await db.select().from(posts).where(eq(posts.id, workflow.entityId)).limit(1);
  if (!post) return workflow;
  if (workflow.entityType === "buddy" && workflow.ownerId === input.viewerId &&
    (input.action === "end" || input.action === "cancel")) {
    const rows = await db.select({ workflow: workflowRecords }).from(workflowEvents)
      .innerJoin(workflowRecords, eq(workflowRecords.id, workflowEvents.workflowId)).where(and(
        eq(workflowRecords.entityType, "buddy"),
        eq(workflowRecords.entityId, workflow.entityId),
        eq(workflowEvents.actorId, input.viewerId),
        eq(workflowEvents.action, input.action),
        or(
          eq(workflowEvents.idempotencyKey, input.idempotencyKey),
          eq(workflowEvents.idempotencyKey, sql`${input.idempotencyKey} || ':' || ${workflowRecords.id}::text`),
        ),
      ));
    await finishBuddyWorkflowActions(input, { rows: rows.map(row => row.workflow), post });
    return workflow;
  }
  return finishWorkflowAction(input, {
    workflow,
    post,
    recipientId: workflow.ownerId === input.viewerId ? workflow.participantId : workflow.ownerId,
  });
}

export async function createWorkflow(input: CreateWorkflowInput) {
  const duplicate = await findIdempotentWorkflow(input.idempotencyKey, input.viewerId);
  if (duplicate) {
    if (
      (duplicate.entityType === "errand" || duplicate.entityType === "buddy") &&
      duplicate.stage === "request_pending"
    ) return duplicate;
    const [post] = await getDatabase()
      .select()
      .from(posts)
      .where(eq(posts.id, duplicate.entityId))
      .limit(1);
    return post
      ? attachConversationAndTask({
          workflow: duplicate,
          postTitle: post.title,
          postFeatureData: post.featureData,
          actorId: input.viewerId,
          recipientId: duplicate.ownerId,
          idempotencyKey: input.idempotencyKey,
          sharedConversation:
            duplicate.entityType === "buddy" && Boolean(duplicate.conversationId),
        })
      : duplicate;
  }
  const db = getDatabase();
  const [safetyPost] = await db
    .select({ authorId: posts.authorId })
    .from(posts)
    .where(eq(posts.id, input.postId))
    .limit(1);
  if (safetyPost) {
    await Promise.all([
      assertUsersNotBlocked(input.viewerId, safetyPost.authorId),
      assertModerationCapability(input.viewerId, "message.send"),
      assertModerationCapability(safetyPost.authorId, "message.send"),
    ]);
  }
  if (!(await findPost(input.postId, input.viewerId))) {
    throw new ApiError(404, "not_found", "对应的功能圈内容不存在或不可见。");
  }
  let created: {
    workflow: typeof workflowRecords.$inferSelect;
    post: typeof posts.$inferSelect;
  };
  try {
    created = await db.transaction(async (tx) => {
    await tx.execute(sql`select id from posts where id = ${input.postId} for update`);
    const [post] = await tx
      .select()
      .from(posts)
      .where(and(eq(posts.id, input.postId), isNull(posts.deletedAt)))
      .limit(1);
    if (!post || post.type !== input.type) {
      throw new ApiError(404, "not_found", "对应的功能圈内容不存在。");
    }
    if (post.authorId === input.viewerId) {
      throw new ApiError(400, "own_content", "不能参与自己发布的事项。");
    }
    await assertWorkflowPostVisible(tx, post, input.viewerId);
    if (post.status !== "active") {
      throw new ApiError(409, "not_available", "这条内容当前不能发起新的协作。");
    }
    const expiresAt =
      stringValue(post.featureData.expiresAt) ||
      stringValue(post.featureData.deadline);
    if (expiresAt && !Number.isNaN(Date.parse(expiresAt)) && Date.parse(expiresAt) <= Date.now()) {
      throw new ApiError(409, "expired", "这条内容已经过期，不能再发起协作。");
    }
    if (input.type === "skills" && !stringValue(input.details?.preferredTime)) {
      throw new ApiError(400, "preferred_time_required", "请填写期望服务时间。");
    }
    if (input.type === "lost" && stringValue(input.details?.verification).length < 4) {
      throw new ApiError(400, "verification_required", "请补充至少 4 个字的核对信息。");
    }

    const [existing] = await tx
      .select()
      .from(workflowRecords)
      .where(
        and(
          eq(workflowRecords.entityType, input.type),
          eq(workflowRecords.entityId, post.id),
          eq(workflowRecords.participantId, input.viewerId),
          inArray(workflowRecords.status, [...ACTIVE_STATUSES]),
        ),
      )
      .limit(1);
    if (existing) return { workflow: existing, post };

    const stage = initialStage(input.type);
    const lostKind: LostWorkflowKind | undefined =
      input.type === "lost"
        ? (input.details?.lostKind ?? (post.featureData.kind === "found" ? "claim" : "clue"))
        : undefined;
    const [workflow] = await tx
      .insert(workflowRecords)
      .values({
        entityType: input.type,
        entityId: post.id,
        ownerId: post.authorId,
        participantId: input.viewerId,
        status: workflowStageStatus(stage),
        stage,
        conversationId: null,
        dueAt: workflowDueAt(post.featureData),
        payload: {
          preferredTime: stringValue(input.details?.preferredTime),
          note: stringValue(input.details?.note),
          lostKind,
          verification: stringValue(input.details?.verification),
        },
      })
      .returning();
    if (!workflow) throw new ApiError(500, "workflow_failed", "暂时无法创建协作流程。");
    await tx.insert(workflowEvents).values({
      workflowId: workflow.id,
      actorId: input.viewerId,
      action: "create",
      toStage: stage,
      metadata: { type: input.type },
      idempotencyKey: input.idempotencyKey,
    });
    await tx
      .insert(notifications)
      .values({
        recipientId: post.authorId,
        actorId: input.viewerId,
        category: "workflow",
        eventKey: `workflow:create:${workflow.id}`,
        entityType: "post",
        entityId: post.id,
        title: actionTitle(input.type, "create"),
        body: post.title,
      })
      .onConflictDoNothing();
      return { workflow, post };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const replay = await findIdempotentWorkflow(input.idempotencyKey, input.viewerId);
      if (replay) {
        if (
          (replay.entityType === "errand" || replay.entityType === "buddy") &&
          replay.stage === "request_pending"
        ) return replay;
        const [post] = await getDatabase()
          .select()
          .from(posts)
          .where(eq(posts.id, replay.entityId))
          .limit(1);
        if (post) {
          return attachConversationAndTask({
            workflow: replay,
            postTitle: post.title,
            postFeatureData: post.featureData,
            actorId: input.viewerId,
            recipientId: replay.ownerId,
            idempotencyKey: input.idempotencyKey,
            sharedConversation:
              replay.entityType === "buddy" && Boolean(replay.conversationId),
          });
        }
        return replay;
      }
      throw new ApiError(409, "idempotency_conflict", "这次操作标识已被使用，请重新提交。");
    }
    throw error;
  }

  if (input.type === "errand" || input.type === "buddy") {
    return created.workflow;
  }
  return attachConversationAndTask({
    workflow: created.workflow,
    postTitle: created.post.title,
    postFeatureData: created.post.featureData,
    actorId: input.viewerId,
    recipientId: created.post.authorId,
    idempotencyKey: input.idempotencyKey,
    sharedConversation: false,
  });
}

async function endBuddyWorkflows(input: ActWorkflowInput, cancel = false) {
  const db = getDatabase();
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select id from workflow_records where id = ${input.workflowId} for update`);
    const [selected] = await tx
      .select({ workflow: workflowRecords, post: posts })
      .from(workflowRecords)
      .innerJoin(posts, eq(posts.id, workflowRecords.entityId))
      .where(eq(workflowRecords.id, input.workflowId))
      .limit(1);
    if (!selected || selected.workflow.entityType !== "buddy") {
      throw new ApiError(404, "not_found", "搭子流程不存在。");
    }
    if (selected.workflow.ownerId !== input.viewerId) {
      throw new ApiError(403, "forbidden", "只有发起人可以结束搭子活动。");
    }
    const active = await tx
      .select()
      .from(workflowRecords)
      .where(
        and(
          eq(workflowRecords.entityType, "buddy"),
          eq(workflowRecords.entityId, selected.workflow.entityId),
          eq(workflowRecords.stage, "joined"),
        ),
      );
    const nextStage: WorkflowStage = cancel ? "cancelled" : "confirmation_pending";
    const updatedRows: Array<typeof workflowRecords.$inferSelect> = [];
    for (const workflow of active) {
      const [updated] = await tx
        .update(workflowRecords)
        .set({
          stage: nextStage,
          status: workflowStageStatus(nextStage),
          version: workflow.version + 1,
          cancelledAt: cancel ? new Date() : null,
          cancelledById: cancel ? input.viewerId : null,
          cancelReason: cancel ? input.reason ?? "发起人取消活动" : "",
          updatedAt: new Date(),
        })
        .where(and(eq(workflowRecords.id, workflow.id), eq(workflowRecords.version, workflow.version)))
        .returning();
      if (!updated) continue;
      updatedRows.push(updated);
      await tx.insert(workflowEvents).values({
        workflowId: workflow.id,
        actorId: input.viewerId,
        action: cancel ? "cancel" : "end",
        fromStage: workflow.stage,
        toStage: nextStage,
        reason: input.reason ?? "",
        idempotencyKey:
          workflow.id === selected.workflow.id
            ? input.idempotencyKey
            : `${input.idempotencyKey}:${workflow.id}`,
      });
      if (!cancel) {
        await tx
          .insert(workflowConfirmations)
          .values({ workflowId: workflow.id, userId: input.viewerId, role: "owner" })
          .onConflictDoNothing();
      }
      if (workflow.participantId) {
        await tx
          .insert(notifications)
          .values({
            recipientId: workflow.participantId,
            actorId: input.viewerId,
            category: "workflow",
            eventKey: `workflow:${cancel ? "cancelled" : "ended"}:${workflow.id}`,
            entityType: "post",
            entityId: selected.post.id,
            title: cancel ? "发起人取消了搭子活动" : actionTitle("buddy", "end"),
            body: selected.post.title,
          })
          .onConflictDoNothing();
      }
    }
    await tx
      .update(posts)
      .set({ status: cancel ? "closed" : "completed", updatedAt: new Date() })
      .where(eq(posts.id, selected.post.id));
    if (cancel && selected.workflow.conversationId) {
      await tx
        .update(conversations)
        .set({ closedAt: new Date(), updatedAt: new Date() })
        .where(eq(conversations.id, selected.workflow.conversationId));
    }
    return { rows: updatedRows, post: selected.post };
  });
  return finishBuddyWorkflowActions(input, result);
}

export async function actOnWorkflow(input: ActWorkflowInput) {
  const duplicate = await findIdempotentWorkflow(input.idempotencyKey, input.viewerId);
  if (duplicate) return replayWorkflowActionEffects(input, duplicate);
  const preliminary = await getDatabase()
    .select({ workflow: workflowRecords })
    .from(workflowRecords)
    .where(eq(workflowRecords.id, input.workflowId))
    .limit(1);
  const preliminaryWorkflow = preliminary[0]?.workflow;
  if (input.action === "accept" && preliminaryWorkflow?.participantId) {
    await Promise.all([
      assertUsersNotBlocked(preliminaryWorkflow.ownerId, preliminaryWorkflow.participantId),
      assertModerationCapability(preliminaryWorkflow.ownerId, "message.send"),
      assertModerationCapability(preliminaryWorkflow.participantId, "message.send"),
    ]);
  }
  if (
    preliminary[0]?.workflow.entityType === "buddy" &&
    input.action === "end"
  ) {
    return endBuddyWorkflows(input, false);
  }
  if (
    preliminary[0]?.workflow.entityType === "buddy" &&
    input.action === "cancel" &&
    preliminary[0].workflow.ownerId === input.viewerId
  ) {
    return endBuddyWorkflows(input, true);
  }

  const db = getDatabase();
  let result: {
    workflow: typeof workflowRecords.$inferSelect;
    post: typeof posts.$inferSelect;
    recipientId: string | null;
  };
  try {
    result = await db.transaction(async (tx) => {
    if (
      input.action === "accept" &&
      (preliminaryWorkflow?.entityType === "market" ||
        preliminaryWorkflow?.entityType === "lost" ||
        preliminaryWorkflow?.entityType === "errand" ||
        preliminaryWorkflow?.entityType === "buddy")
    ) {
      // Every single-winner acceptance locks the shared post before its own
      // workflow row. This keeps concurrent requests on one deterministic lock
      // order and prevents each transaction from holding the other's workflow.
      await tx.execute(
        sql`select id from posts where id = ${preliminaryWorkflow.entityId} for update`,
      );
    }
    await tx.execute(
      sql`select id from workflow_records where id = ${input.workflowId} for update`,
    );
    const [row] = await tx
      .select({ workflow: workflowRecords, post: posts })
      .from(workflowRecords)
      .innerJoin(posts, eq(posts.id, workflowRecords.entityId))
      .where(eq(workflowRecords.id, input.workflowId))
      .limit(1);
    if (!row || isTerminalWorkflowStage(row.workflow.stage as WorkflowStage)) {
      throw new ApiError(409, "workflow_not_active", "这条协作已经结束或不存在。");
    }
    const role: WorkflowRole =
      row.workflow.ownerId === input.viewerId
        ? "owner"
        : row.workflow.participantId === input.viewerId
          ? "participant"
          : (() => {
              throw new ApiError(403, "forbidden", "你不是这条协作的参与者。");
            })();
    const type = row.workflow.entityType as WorkflowType;
    const lostKind = row.workflow.payload.lostKind as LostWorkflowKind | undefined;
    const transition = resolveWorkflowTransition({
      type,
      stage: row.workflow.stage as WorkflowStage,
      role,
      action: input.action,
      lostKind,
    });
    if (!transition) {
      throw new ApiError(409, "invalid_transition", "当前阶段不能执行这个操作。");
    }
    if (["cancel", "leave"].includes(input.action) && !(input.reason ?? "").trim()) {
      throw new ApiError(400, "reason_required", "请简单说明取消或退出原因。");
    }

    const campusAcceptance =
      input.action === "accept" && (type === "errand" || type === "buddy")
        ? await acceptCampusRealLifeApplication({
            tx,
            workflow: row.workflow,
            post: row.post,
            actorId: input.viewerId,
            idempotencyKey: input.idempotencyKey,
          })
        : null;

    if (type === "market" && input.action === "accept") {
      const [reserved] = await tx
        .update(posts)
        .set({ status: "reserved", updatedAt: new Date() })
        .where(and(eq(posts.id, row.post.id), eq(posts.status, "active")))
        .returning({ id: posts.id });
      if (!reserved) throw new ApiError(409, "already_reserved", "商品已经为其他同学预留。");
      const competitors = await tx
        .select()
        .from(workflowRecords)
        .where(
          and(
            eq(workflowRecords.entityType, "market"),
            eq(workflowRecords.entityId, row.post.id),
            eq(workflowRecords.stage, "intent_pending"),
            ne(workflowRecords.id, row.workflow.id),
          ),
        );
      for (const competitor of competitors) {
        await tx
          .update(workflowRecords)
          .set({
            stage: "rejected",
            status: "cancelled",
            cancelReason: "商品已为其他同学预留",
            cancelledAt: new Date(),
            version: competitor.version + 1,
            updatedAt: new Date(),
          })
          .where(eq(workflowRecords.id, competitor.id));
        await tx.insert(workflowEvents).values({
          workflowId: competitor.id,
          actorId: input.viewerId,
          action: "superseded",
          fromStage: competitor.stage,
          toStage: "rejected",
          reason: "商品已为其他同学预留",
          idempotencyKey: `${input.idempotencyKey}:superseded:${competitor.id}`,
        });
        if (competitor.participantId) {
          await tx
            .insert(notifications)
            .values({
              recipientId: competitor.participantId,
              actorId: input.viewerId,
              category: "workflow",
              eventKey: `workflow:superseded:${competitor.id}`,
              entityType: "post",
              entityId: row.post.id,
              title: "商品已为另一位同学预留",
              body: row.post.title,
            })
            .onConflictDoNothing();
        }
      }
    }

    const now = new Date();
    const isCancelled = transition.nextStatus === "cancelled";
    const isCompleted = transition.nextStatus === "completed";
    const [updated] = await tx
      .update(workflowRecords)
      .set({
        stage: transition.nextStage,
        status: transition.nextStatus,
        version: row.workflow.version + 1,
        cancelledAt: isCancelled ? now : null,
        cancelledById: isCancelled ? input.viewerId : null,
        cancelReason: isCancelled ? input.reason ?? "" : "",
        completedAt: isCompleted ? now : null,
        conversationId:
          campusAcceptance?.conversationId ?? row.workflow.conversationId,
        updatedAt: now,
      })
      .where(
        and(
          eq(workflowRecords.id, row.workflow.id),
          eq(workflowRecords.version, row.workflow.version),
        ),
      )
      .returning();
    if (!updated) throw new ApiError(409, "workflow_changed", "状态刚刚发生变化，请刷新后重试。");

    if (transition.nextStatus === "awaiting_confirmation" || isCompleted) {
      await tx
        .insert(workflowConfirmations)
        .values({ workflowId: updated.id, userId: input.viewerId, role })
        .onConflictDoNothing();
      if (type === "lost" && lostKind === "clue" && isCompleted && updated.participantId) {
        await tx
          .insert(workflowConfirmations)
          .values({ workflowId: updated.id, userId: updated.participantId, role: "participant" })
          .onConflictDoNothing();
      }
    }
    await tx.insert(workflowEvents).values({
      workflowId: updated.id,
      actorId: input.viewerId,
      action: input.action,
      fromStage: row.workflow.stage,
      toStage: transition.nextStage,
      reason: input.reason ?? "",
      idempotencyKey: input.idempotencyKey,
    });

    if (type === "market") {
      if (input.action === "cancel" && row.workflow.stage === "reserved") {
        await tx.update(posts).set({ status: "active", updatedAt: now }).where(eq(posts.id, row.post.id));
      } else if (input.action === "handoff") {
        await tx.update(posts).set({ status: "in_progress", updatedAt: now }).where(eq(posts.id, row.post.id));
      } else if (isCompleted) {
        await tx.update(posts).set({ status: "sold", updatedAt: now }).where(eq(posts.id, row.post.id));
      }
    } else if (type === "errand") {
      if (input.action === "cancel") {
        await tx
          .update(posts)
          .set({ status: role === "participant" ? "active" : "cancelled", updatedAt: now })
          .where(eq(posts.id, row.post.id));
      } else if (isCompleted) {
        await tx.update(posts).set({ status: "completed", updatedAt: now }).where(eq(posts.id, row.post.id));
      }
    } else if (type === "lost") {
      if (input.action === "accept") {
        const [acceptedPost] = await tx
          .update(posts)
          .set({ status: "in_progress", updatedAt: now })
          .where(and(eq(posts.id, row.post.id), eq(posts.status, "active")))
          .returning({ id: posts.id });
        if (!acceptedPost) {
          throw new ApiError(409, "already_accepted", "发布者已经采纳了另一条信息。");
        }
        if (lostKind === "claim") {
          const competingClaims = await tx
            .select()
            .from(workflowRecords)
            .where(
              and(
                eq(workflowRecords.entityType, "lost"),
                eq(workflowRecords.entityId, row.post.id),
                eq(workflowRecords.stage, "submitted"),
                ne(workflowRecords.id, row.workflow.id),
              ),
            );
          for (const competing of competingClaims) {
            if (competing.payload.lostKind !== "claim") continue;
            await tx
              .update(workflowRecords)
              .set({
                stage: "rejected",
                status: "cancelled",
                cancelReason: "发布者已采纳其他认领申请",
                cancelledAt: now,
                version: competing.version + 1,
                updatedAt: now,
              })
              .where(eq(workflowRecords.id, competing.id));
            await tx.insert(workflowEvents).values({
              workflowId: competing.id,
              actorId: input.viewerId,
              action: "superseded",
              fromStage: competing.stage,
              toStage: "rejected",
              reason: "发布者已采纳其他认领申请",
              idempotencyKey: `${input.idempotencyKey}:superseded:${competing.id}`,
            });
            if (competing.participantId) {
              await tx
                .insert(notifications)
                .values({
                  recipientId: competing.participantId,
                  actorId: input.viewerId,
                  category: "workflow",
                  eventKey: `workflow:superseded:${competing.id}`,
                  entityType: "post",
                  entityId: row.post.id,
                  title: "发布者采纳了另一条认领申请",
                  body: row.post.title,
                })
                .onConflictDoNothing();
            }
          }
        }
      } else if (input.action === "cancel" && row.workflow.stage === "accepted") {
        await tx.update(posts).set({ status: "active", updatedAt: now }).where(eq(posts.id, row.post.id));
      } else if (isCompleted) {
        const postStatus = row.post.featureData.kind === "found" ? "returned" : "found";
        await tx.update(posts).set({ status: postStatus, updatedAt: now }).where(eq(posts.id, row.post.id));
      }
    }

    if (type === "buddy" && input.action === "leave" && updated.conversationId) {
      const [conversation] = await tx
        .select({ type: conversations.type })
        .from(conversations)
        .where(eq(conversations.id, updated.conversationId))
        .limit(1);
      if (conversation) {
        await tx
          .delete(conversationMembers)
          .where(
            and(
              eq(conversationMembers.conversationId, updated.conversationId),
              eq(conversationMembers.userId, input.viewerId),
            ),
          );
      }
      await tx
        .update(posts)
        .set({ status: "active", updatedAt: now })
        .where(and(eq(posts.id, row.post.id), eq(posts.status, "full")));
    }

    const recipientId = role === "owner" ? updated.participantId : updated.ownerId;
    if (recipientId) {
      await tx
        .insert(notifications)
        .values({
          recipientId,
          actorId: input.viewerId,
          category: "workflow",
          eventKey: `workflow:${input.action}:${updated.id}:${updated.version}`,
          entityType: "post",
          entityId: row.post.id,
          title: isCancelled
            ? `${input.viewerNickname}取消了本次协作`
            : actionTitle(type, input.action),
          body: row.post.title,
        })
        .onConflictDoNothing();
    }
      return { workflow: updated, post: row.post, recipientId };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const replay = await findIdempotentWorkflow(input.idempotencyKey, input.viewerId);
      if (replay) return replayWorkflowActionEffects(input, replay);
      throw new ApiError(409, "idempotency_conflict", "这次操作标识已被使用，请重新提交。");
    }
    if (isConcurrencyConflict(error)) {
      throw new ApiError(409, "workflow_changed", "状态刚刚发生变化，请刷新后重试。");
    }
    throw error;
  }

  return finishWorkflowAction(input, result);
}

export async function listWorkflowsForUser(input: {
  viewerId: string;
  limit?: number;
  cursor?: string | null;
  postId?: string;
}) {
  const db = getDatabase();
  const limit = Math.min(Math.max(input.limit ?? 30, 1), 50);
  const decodeCursor = (value: string | null | undefined): { updatedAt: string; id: string | null } | null => {
    if (!value) return null;
    try {
      const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as { updatedAt?: unknown; id?: unknown };
      if (
        typeof parsed.updatedAt === "string" && typeof parsed.id === "string" &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(parsed.updatedAt) &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parsed.id)
      ) {
        const date = new Date(parsed.updatedAt);
        if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 19) === parsed.updatedAt.slice(0, 19)) {
          return { updatedAt: parsed.updatedAt, id: parsed.id };
        }
      }
    } catch {
      // Older clients send an ISO timestamp instead of the composite cursor.
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : { updatedAt: date.toISOString(), id: null };
  };
  const cursor = decodeCursor(input.cursor);
  const cursorCondition = cursor
    ? cursor.id
      ? or(
          sql`${workflowRecords.updatedAt} < ${cursor.updatedAt}::timestamptz`,
          and(
            sql`${workflowRecords.updatedAt} = ${cursor.updatedAt}::timestamptz`,
            lt(workflowRecords.id, cursor.id),
          ),
        )
      : sql`${workflowRecords.updatedAt} < ${cursor.updatedAt}::timestamptz`
    : undefined;
  const rows = await db
    .select({
      workflow: workflowRecords,
      post: posts,
      // Keep PostgreSQL's microseconds; a JS Date would truncate the boundary.
      cursorTimestamp: sql<string>`to_char(${workflowRecords.updatedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(workflowRecords)
    .innerJoin(posts, eq(posts.id, workflowRecords.entityId))
    .where(
      and(
        or(
          eq(workflowRecords.ownerId, input.viewerId),
          eq(workflowRecords.participantId, input.viewerId),
        ),
        isNull(posts.deletedAt),
        input.postId ? eq(workflowRecords.entityId, input.postId) : undefined,
        cursorCondition,
      ),
    )
    .orderBy(desc(workflowRecords.updatedAt), desc(workflowRecords.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const userIds = Array.from(
    new Set(
      page.flatMap(({ workflow }) =>
        [workflow.ownerId, workflow.participantId].filter(Boolean) as string[],
      ),
    ),
  );
  const reviewableWorkflowIds = page
    .filter(
      ({ workflow }) =>
        workflow.status === "completed" &&
        ["errand", "skills"].includes(workflow.entityType),
    )
    .map(({ workflow }) => workflow.id);
  const [profileRows, reviewRows] = await Promise.all([
    userIds.length
      ? db
          .select({ userId: profiles.userId, nickname: profiles.nickname, initials: profiles.initials })
          .from(profiles)
          .where(inArray(profiles.userId, userIds))
      : Promise.resolve([]),
    reviewableWorkflowIds.length
      ? db
          .select({ entityId: reviews.entityId, createdAt: reviews.createdAt })
          .from(reviews)
          .where(
            and(
              eq(reviews.reviewerId, input.viewerId),
              inArray(reviews.entityId, reviewableWorkflowIds),
            ),
          )
      : Promise.resolve([]),
  ]);
  const profileById = new Map(profileRows.map((profile) => [profile.userId, profile]));
  const reviewByWorkflow = new Map(
    reviewRows.map((review) => [review.entityId, review.createdAt]),
  );
  const last = page.at(-1);
  return {
    items: page.map(({ workflow, post }) =>
      workflowListItem(
        workflow,
        post,
        input.viewerId,
        profileById,
        reviewByWorkflow,
      ),
    ),
    nextCursor: rows.length > limit && last
      ? Buffer.from(JSON.stringify({ updatedAt: last.cursorTimestamp, id: last.workflow.id })).toString("base64url")
      : null,
  };
}

function workflowListItem(
  workflow: typeof workflowRecords.$inferSelect,
  post: typeof posts.$inferSelect,
  viewerId: string,
  profileById: Map<string, { userId: string; nickname: string; initials: string }>,
  reviewByWorkflow = new Map<string, Date>(),
) {
  const role: WorkflowRole = workflow.ownerId === viewerId ? "owner" : "participant";
  const type = workflow.entityType as WorkflowType;
  const lostKind = workflow.payload.lostKind as LostWorkflowKind | undefined;
  const availableActions = getAvailableWorkflowActions({
    type,
    stage: workflow.stage as WorkflowStage,
    role,
    lostKind,
  });
  const counterpartId = role === "owner" ? workflow.participantId : workflow.ownerId;
  const submittedAt = reviewByWorkflow.get(workflow.id) ?? null;
  const reviewEligible =
    workflow.status === "completed" &&
    Boolean(workflow.participantId) &&
    ["errand", "skills"].includes(type);
  return {
    id: workflow.id,
    ownerId: workflow.ownerId,
    participantId: workflow.participantId,
    entityType: type,
    status: workflow.status,
    stage: workflow.stage,
    version: workflow.version,
    conversationId: workflow.conversationId,
    dueAt: workflow.dueAt?.toISOString() ?? null,
    cancelReason: workflow.cancelReason,
    updatedAt: workflow.updatedAt.toISOString(),
    completedAt: workflow.completedAt?.toISOString() ?? null,
    post: {
      id: post.id,
      title: post.title,
      status: post.status,
      type: post.type,
      featureData: post.featureData,
    },
    owner: profileById.get(workflow.ownerId) ?? {
      userId: workflow.ownerId,
      nickname: "同学",
      initials: "同",
    },
    counterpart: counterpartId
      ? profileById.get(counterpartId) ?? {
          userId: counterpartId,
          nickname: "同学",
          initials: "同",
        }
      : null,
    viewer: {
      role,
      availableActions,
      needsAction: availableActions.some((action) =>
        ["accept", "handoff", "submit_completion", "confirm", "confirm_clue", "end"].includes(action),
      ),
      review: {
        eligible: reviewEligible,
        submitted: Boolean(submittedAt),
        submittedAt: submittedAt?.toISOString() ?? null,
      },
    },
    details: {
      preferredTime: stringValue(workflow.payload.preferredTime),
      note: stringValue(workflow.payload.note),
      lostKind,
    },
  };
}

export async function getWorkflowForUser(input: {
  viewerId: string;
  workflowId: string;
}) {
  const db = getDatabase();
  const [row] = await db
    .select({ workflow: workflowRecords, post: posts })
    .from(workflowRecords)
    .innerJoin(posts, eq(posts.id, workflowRecords.entityId))
    .where(
      and(
        eq(workflowRecords.id, input.workflowId),
        or(
          eq(workflowRecords.ownerId, input.viewerId),
          eq(workflowRecords.participantId, input.viewerId),
        ),
      ),
    )
    .limit(1);
  if (!row) throw new ApiError(404, "not_found", "协作流程不存在。");
  const userIds = [row.workflow.ownerId, row.workflow.participantId].filter(Boolean) as string[];
  const [profileRows, events, reviewRows] = await Promise.all([
    db
      .select({ userId: profiles.userId, nickname: profiles.nickname, initials: profiles.initials })
      .from(profiles)
      .where(inArray(profiles.userId, userIds)),
    db
      .select()
      .from(workflowEvents)
      .where(eq(workflowEvents.workflowId, row.workflow.id))
      .orderBy(workflowEvents.createdAt),
    db
      .select({ entityId: reviews.entityId, createdAt: reviews.createdAt })
      .from(reviews)
      .where(
        and(
          eq(reviews.entityId, row.workflow.id),
          eq(reviews.reviewerId, input.viewerId),
        ),
      )
      .limit(1),
  ]);
  const item = workflowListItem(
    row.workflow,
    row.post,
    input.viewerId,
    new Map(profileRows.map((profile) => [profile.userId, profile])),
    new Map(reviewRows.map((review) => [review.entityId, review.createdAt])),
  );
  return {
    ...item,
    details: {
      ...item.details,
      ...(row.workflow.entityType === "lost"
        ? { verification: stringValue(row.workflow.payload.verification) }
        : {}),
    },
    events: events.map((event) => ({
      id: event.id,
      action: event.action,
      fromStage: event.fromStage,
      toStage: event.toStage,
      reason: event.reason,
      actorId: event.actorId,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}

export async function findActiveWorkflowForPost(input: {
  viewerId: string;
  postId: string;
}) {
  const rows = await getDatabase()
    .select({ id: workflowRecords.id })
    .from(workflowRecords)
    .where(
      and(
        eq(workflowRecords.entityId, input.postId),
        or(
          eq(workflowRecords.ownerId, input.viewerId),
          eq(workflowRecords.participantId, input.viewerId),
        ),
        inArray(workflowRecords.status, [...ACTIVE_STATUSES]),
      ),
    )
    .orderBy(desc(workflowRecords.updatedAt));
  if (!rows[0]) return null;
  return getWorkflowForUser({ viewerId: input.viewerId, workflowId: rows[0].id });
}
