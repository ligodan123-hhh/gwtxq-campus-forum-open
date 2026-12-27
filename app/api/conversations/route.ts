import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  requireCampusMember,
  requireCommunityMutation,
} from "@/lib/server/auth/session";
import { findDirectConversation, listConversations } from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import {
  conversationMembers,
  conversations,
  follows,
  users,
} from "@/lib/server/db/schema";
import { ensureDirectConversation } from "@/lib/server/direct-conversation-service";
import { assertCanStartDirectMessage } from "@/lib/server/messaging-permissions";
import { and, eq } from "drizzle-orm";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { ensureAccountDirectConversation } from "@/lib/server/account-conversations";

export async function GET(request: Request) {
  return withApi(async (timing) => {
    const viewer = await timing.measure("auth", requireCampusMember);
    const archived = new URL(request.url).searchParams.get("archived") === "1";
    return timing.measure("conversations", () =>
      listConversations(viewer.user.id, { archived }),
    );
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("conversation.create");
    await enforceRateLimit({
      key: `conversation-create:${viewer.user.id}`,
      limit: 20,
      windowMs: 60 * 60 * 1_000,
      message: "发起私信过于频繁，请稍后再试。",
    });
    const input = z
      .object({
        targetUserId: z.string().uuid().optional(),
        targetAccountId: z.string().uuid().optional(),
        actingAccountId: z.string().uuid().nullable().optional(),
      })
      .refine(
        (value) => Boolean(value.targetUserId) !== Boolean(value.targetAccountId),
        "请选择一个私信目标。",
      )
      .parse(await request.json());
    if (input.targetAccountId)
      return ensureAccountDirectConversation({
        viewerId: viewer.user.id,
        actingAccountId: input.actingAccountId,
        targetAccountId: input.targetAccountId,
      });
    const targetUserId = input.targetUserId!;
    if (targetUserId === viewer.user.id) throw new ApiError(400, "invalid_target", "不能给自己发私信。" );
    const db = getDatabase();
    const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!target) throw new ApiError(404, "not_found", "用户不存在。" );
    await assertCanStartDirectMessage(viewer.user.id, targetUserId);
    const existing = await findDirectConversation(viewer.user.id, targetUserId);
    if (existing) {
      const [conversation] = await db
        .select()
        .from(conversations)
        .where(eq(conversations.id, existing))
        .limit(1);
      if (conversation?.requestStatus === "rejected") {
        throw new ApiError(
          403,
          "message_request_rejected",
          "对方已拒绝这次消息请求，暂时不能再次发起。",
        );
      }
      const reopened = await ensureDirectConversation({
        userA: viewer.user.id,
        userB: targetUserId,
        requestStatus: conversation?.requestStatus ?? "accepted",
        requestedById: conversation?.requestedById,
        reopenForUserIds: [viewer.user.id],
      });
      return {
        id: reopened.id,
        existing: true,
        requestStatus: reopened.requestStatus,
      };
    }
    const [targetFollowsViewer] = await db
      .select({ followerId: follows.followerId })
      .from(follows)
      .where(
        and(
          eq(follows.followerId, targetUserId),
          eq(follows.followedId, viewer.user.id),
        ),
      )
      .limit(1);
    const requestStatus = targetFollowsViewer ? "accepted" : "pending";
    const conversation = await ensureDirectConversation({
      userA: viewer.user.id,
      userB: targetUserId,
      requestStatus,
      requestedById: requestStatus === "pending" ? viewer.user.id : null,
      reopenForUserIds: [viewer.user.id],
    });
    return {
      id: conversation.id,
      existing: false,
      requestStatus: conversation.requestStatus,
    };
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const input = z
      .object({
        conversationId: z.string().uuid(),
        pinned: z.boolean().optional(),
        muted: z.boolean().optional(),
        archived: z.boolean().optional(),
      })
      .refine(
        (value) =>
          value.pinned !== undefined ||
          value.muted !== undefined ||
          value.archived !== undefined,
        {
          message: "至少需要修改一个会话设置。",
        },
      )
      .parse(await request.json());
    const db = getDatabase();
    const [membership] = await db
      .update(conversationMembers)
      .set({
        ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
        ...(input.muted !== undefined ? { muted: input.muted } : {}),
        ...(input.archived !== undefined
          ? { archivedAt: input.archived ? new Date() : null }
          : {}),
      })
      .where(
        and(
          eq(conversationMembers.conversationId, input.conversationId),
          eq(conversationMembers.userId, viewer.user.id),
        ),
      )
      .returning({
        conversationId: conversationMembers.conversationId,
        pinned: conversationMembers.pinned,
        muted: conversationMembers.muted,
        archivedAt: conversationMembers.archivedAt,
      });
    if (!membership) throw new ApiError(404, "not_found", "会话不存在或你已不在会话中。" );
    return membership;
  });
}
