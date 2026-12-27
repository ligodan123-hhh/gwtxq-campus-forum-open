import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { requireConversationMember } from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import {
  conversationAccountMembers,
  conversationMembers,
  conversations,
  notifications,
} from "@/lib/server/db/schema";
import { assertUsersNotBlocked } from "@/lib/server/messaging-permissions";
import { resolveActingAccount } from "@/lib/server/community-accounts";
import { assertAccountsNotBlocked } from "@/lib/server/account-conversations";

const schema = z.object({
  action: z.enum(["accept", "reject"]),
  actingAccountId: z.string().uuid().nullable().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("conversation.create");
    const { id } = await params;
    const input = schema.parse(await request.json());
    const { conversation } = await requireConversationMember(
      id,
      viewer.user.id,
    );
    if (conversation.type !== "dm" || conversation.requestStatus !== "pending") {
      throw new ApiError(
        409,
        "message_request_unavailable",
        "这次消息请求已经处理或不需要处理。",
      );
    }
    const db = getDatabase();
    const accountMembers = await db
      .select({ accountId: conversationAccountMembers.accountId })
      .from(conversationAccountMembers)
      .where(eq(conversationAccountMembers.conversationId, id));
    const accountConversation = accountMembers.length > 0;
    let actingAccountId: string | null = null;
    if (accountConversation) {
      const actor = await resolveActingAccount({
        viewerId: viewer.user.id,
        actingAccountId: input.actingAccountId,
        capability: "manage_inbox",
      });
      if (!accountMembers.some((item) => item.accountId === actor.id))
        throw new ApiError(
          403,
          "acting_account_not_in_conversation",
          "当前账号不是该会话的参与方。",
        );
      actingAccountId = actor.id;
      if (input.action === "accept") {
        for (const member of accountMembers) {
          if (member.accountId !== actor.id)
            await assertAccountsNotBlocked(actor.id, member.accountId);
        }
      }
    }
    const viewerIsRequester = accountConversation
      ? Boolean(
          conversation.requestedByAccountId &&
            conversation.requestedByAccountId === actingAccountId,
        )
      : conversation.requestedById === viewer.user.id;
    if (!conversation.requestedById || viewerIsRequester) {
      throw new ApiError(
        403,
        "message_request_recipient_required",
        "只有收到请求的一方可以接受或拒绝。",
      );
    }
    const requesterId = conversation.requestedById;
    if (input.action === "accept" && !accountConversation) {
      await assertUsersNotBlocked(viewer.user.id, requesterId);
    }
    const nextStatus = input.action === "accept" ? "accepted" : "rejected";
    const now = new Date();
    const [updated] = await db.transaction(async (tx) => {
      const row = await tx
        .update(conversations)
        .set({
          requestStatus: nextStatus,
          closedAt: input.action === "reject" ? now : null,
          updatedAt: now,
        })
        .where(
          and(
            eq(conversations.id, id),
            eq(conversations.requestStatus, "pending"),
          ),
        )
        .returning();
      if (!row[0]) {
        throw new ApiError(
          409,
          "message_request_changed",
          "请求状态已经变化，请刷新后重试。",
        );
      }
      if (input.action === "reject") {
        await tx
          .update(conversationMembers)
          .set({ archivedAt: now })
          .where(
            and(
              eq(conversationMembers.conversationId, id),
              eq(conversationMembers.userId, viewer.user.id),
            ),
          );
      }
      await tx
        .insert(notifications)
        .values({
          recipientId: requesterId,
          actorId: viewer.user.id,
          category: "system",
          eventKey: `message-request-result:${id}`,
          entityType: "conversation",
          entityId: id,
          title:
            input.action === "accept"
              ? "消息请求已接受"
              : "消息请求未被接受",
          body:
            input.action === "accept"
              ? "你们现在可以继续私聊。"
              : "请尊重对方的选择，不要重复发起联系。",
        })
        .onConflictDoNothing();
      return row;
    });
    return { id: updated.id, requestStatus: updated.requestStatus };
  });
}
