import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  requireCampusMember,
  requireCommunityMutation,
} from "@/lib/server/auth/session";
import { recordBadgeEvent } from "@/lib/server/badge-engine";
import { findDirectConversation } from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import {
  notifications,
  posts,
  profiles,
  workflowConfirmations,
  workflowRecords,
} from "@/lib/server/db/schema";

const featureTypes = ["market", "lost", "skills", "buddy"] as const;
const inputSchema = z.object({
  postId: z.string().uuid(),
  action: z.enum(["propose", "confirm", "cancel"]),
  participantId: z.string().uuid().optional(),
});

function completedPostStatus(type: string) {
  if (type === "market") return "sold";
  if (type === "lost") return "returned";
  return "completed";
}

function completionMetric(type: string) {
  return `${type}_completed`;
}

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const postId = new URL(request.url).searchParams.get("postId");
    const rows = await getDatabase()
      .select({ workflow: workflowRecords, post: posts, owner: profiles })
      .from(workflowRecords)
      .innerJoin(posts, eq(posts.id, workflowRecords.entityId))
      .innerJoin(profiles, eq(profiles.userId, workflowRecords.ownerId))
      .where(
        and(
          inArray(workflowRecords.entityType, [...featureTypes]),
          or(
            eq(workflowRecords.ownerId, viewer.user.id),
            eq(workflowRecords.participantId, viewer.user.id),
          ),
          postId ? eq(workflowRecords.entityId, postId) : undefined,
          isNull(posts.deletedAt),
        ),
      )
      .orderBy(desc(workflowRecords.updatedAt));
    return rows.map(({ workflow, post, owner }) => ({
      ...workflow,
      post: {
        id: post.id,
        title: post.title,
        type: post.type,
        status: post.status,
      },
      owner: {
        id: owner.userId,
        nickname: owner.nickname,
        initials: owner.initials,
      },
      viewer: {
        role: workflow.ownerId === viewer.user.id ? "owner" : "participant",
        needsAction:
          workflow.participantId === viewer.user.id &&
          workflow.status === "awaiting_confirmation",
      },
    }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const input = inputSchema.parse(await request.json());
    const viewer = await requireCommunityMutation(
      input.action === "propose" ? "workflow.create" : "workflow.resolve",
    );
    const db = getDatabase();
    const [post] = await db
      .select()
      .from(posts)
      .where(
        and(
          eq(posts.id, input.postId),
          inArray(posts.type, [...featureTypes]),
          isNull(posts.deletedAt),
        ),
      )
      .limit(1);
    if (!post) throw new ApiError(404, "not_found", "对应的功能圈内容不存在。");

    if (input.action === "propose") {
      if (post.authorId !== viewer.user.id)
        throw new ApiError(
          403,
          "forbidden",
          "只有发布者可以发起事后完成确认。",
        );
      if (!input.participantId || input.participantId === viewer.user.id)
        throw new ApiError(
          400,
          "invalid_participant",
          "请选择实际参与的另一位同学。",
        );
      const participantId = input.participantId;
      if (!(await findDirectConversation(viewer.user.id, participantId)))
        throw new ApiError(
          409,
          "conversation_required",
          "只能选择已经私聊沟通过的同学。",
        );
      const [existing] = await db
        .select()
        .from(workflowRecords)
        .where(
          and(
            eq(workflowRecords.entityType, post.type),
            eq(workflowRecords.entityId, post.id),
            eq(workflowRecords.participantId, participantId),
            neCancelled(),
          ),
        )
        .limit(1);
      if (existing) return existing;
      const created = await db.transaction(async (tx) => {
        const rows = await tx
          .insert(workflowRecords)
          .values({
            entityType: post.type,
            entityId: post.id,
            ownerId: post.authorId,
            participantId,
            status: "awaiting_confirmation",
          })
          .returning();
        if (!rows[0]) return rows;
        await tx
          .insert(workflowConfirmations)
          .values({
            workflowId: rows[0].id,
            userId: viewer.user.id,
            role: "owner",
          })
          .onConflictDoNothing();
        await tx
          .insert(notifications)
          .values({
            recipientId: participantId,
            actorId: viewer.user.id,
            category: "workflow",
            eventKey: `completion:proposed:${rows[0].id}`,
            entityType: "post",
            entityId: post.id,
            title: `${viewer.profile.nickname}邀请你确认一次完成记录`,
            body: post.title,
          })
          .onConflictDoNothing();
        return rows;
      });
      return created[0];
    }

    const [workflow] = await db
      .select()
      .from(workflowRecords)
      .where(
        and(
          eq(workflowRecords.entityType, post.type),
          eq(workflowRecords.entityId, post.id),
          or(
            eq(workflowRecords.ownerId, viewer.user.id),
            eq(workflowRecords.participantId, viewer.user.id),
          ),
          inArray(workflowRecords.status, ["awaiting_confirmation", "active"]),
        ),
      )
      .orderBy(desc(workflowRecords.createdAt))
      .limit(1);
    if (!workflow)
      throw new ApiError(409, "workflow_missing", "没有等待处理的完成确认。");

    if (input.action === "cancel") {
      if (workflow.ownerId !== viewer.user.id)
        throw new ApiError(403, "forbidden", "只有发起人可以取消。");
      const [cancelled] = await db
        .update(workflowRecords)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(workflowRecords.id, workflow.id))
        .returning();
      return cancelled;
    }

    if (
      workflow.participantId !== viewer.user.id ||
      workflow.status !== "awaiting_confirmation"
    )
      throw new ApiError(403, "forbidden", "只有被邀请的同学可以确认。");
    const completed = await db.transaction(async (tx) => {
      await tx
        .insert(workflowConfirmations)
        .values({
          workflowId: workflow.id,
          userId: viewer.user.id,
          role: "participant",
        })
        .onConflictDoNothing();
      const rows = await tx
        .update(workflowRecords)
        .set({ status: "completed", updatedAt: new Date() })
        .where(
          and(
            eq(workflowRecords.id, workflow.id),
            eq(workflowRecords.status, "awaiting_confirmation"),
          ),
        )
        .returning();
      if (!rows[0]) return rows;
      await tx
        .update(posts)
        .set({ status: completedPostStatus(post.type), updatedAt: new Date() })
        .where(eq(posts.id, post.id));
      await tx
        .insert(notifications)
        .values({
          recipientId: workflow.ownerId,
          actorId: viewer.user.id,
          category: "workflow",
          eventKey: `completion:confirmed:${workflow.id}`,
          entityType: "post",
          entityId: post.id,
          title: "双方已确认完成记录",
          body: post.title,
        })
        .onConflictDoNothing();
      return rows;
    });
    if (completed[0]) {
      const recipients =
        post.type === "market" || post.type === "buddy"
          ? [workflow.ownerId, viewer.user.id]
          : post.type === "lost"
            ? [viewer.user.id]
            : [workflow.ownerId];
      for (const userId of recipients)
        await recordBadgeEvent({
          userId,
          eventKey: `workflow:${workflow.id}:${post.type}:completed:${userId}`,
          metricKey: completionMetric(post.type),
          entityType: "workflow",
          entityId: workflow.id,
        });
    }
    return completed[0];
  });
}

function neCancelled() {
  return inArray(workflowRecords.status, [
    "pending",
    "active",
    "awaiting_confirmation",
    "completed",
  ]);
}
