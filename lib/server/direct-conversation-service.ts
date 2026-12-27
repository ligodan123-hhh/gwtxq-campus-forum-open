import { and, eq, inArray, sql } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import type { Database } from "@/lib/server/db/client";
import { getDatabase } from "@/lib/server/db/client";
import {
  conversationMembers,
  conversations,
} from "@/lib/server/db/schema";

export type DirectMessageRequestStatus = "accepted" | "pending" | "rejected";

type DatabaseTransaction = Parameters<
  Parameters<Database["transaction"]>[0]
>[0];

type DirectConversationInput = {
  userA: string;
  userB: string;
  requestStatus?: DirectMessageRequestStatus;
  requestedById?: string | null;
  reopenForUserIds?: string[];
};

const REQUEST_STATUS_PRIORITY: Record<DirectMessageRequestStatus, number> = {
  rejected: 0,
  pending: 1,
  accepted: 2,
};

export function directConversationPairKey(userA: string, userB: string) {
  if (!userA || !userB || userA === userB) {
    throw new ApiError(
      400,
      "invalid_direct_conversation",
      "私聊必须由两个不同的有效用户组成。",
    );
  }
  return [userA, userB].sort().join(":");
}

function preferredRequestStatus(
  current: DirectMessageRequestStatus,
  requested: DirectMessageRequestStatus,
) {
  return REQUEST_STATUS_PRIORITY[requested] > REQUEST_STATUS_PRIORITY[current]
    ? requested
    : current;
}

export async function ensureDirectConversationInTransaction(
  tx: DatabaseTransaction,
  input: DirectConversationInput,
) {
  const pairKey = directConversationPairKey(input.userA, input.userB);
  const requestedStatus = input.requestStatus ?? "accepted";

  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`direct-message:${pairKey}`}))`,
  );

  let [conversation] = await tx
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.type, "dm"),
        eq(conversations.dmPairKey, pairKey),
      ),
    )
    .limit(1);

  if (!conversation) {
    [conversation] = await tx
      .insert(conversations)
      .values({
        type: "dm",
        dmPairKey: pairKey,
        requestStatus: requestedStatus,
        requestedById:
          requestedStatus === "pending" ? input.requestedById ?? input.userA : null,
      })
      .onConflictDoNothing()
      .returning();
  }

  if (!conversation) {
    [conversation] = await tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.type, "dm"),
          eq(conversations.dmPairKey, pairKey),
        ),
      )
      .limit(1);
  }

  if (!conversation) {
    throw new ApiError(
      500,
      "conversation_failed",
      "暂时无法创建私聊，请稍后再试。",
    );
  }

  const nextStatus = preferredRequestStatus(
    conversation.requestStatus,
    requestedStatus,
  );
  if (nextStatus !== conversation.requestStatus) {
    const [updated] = await tx
      .update(conversations)
      .set({
        requestStatus: nextStatus,
        requestedById:
          nextStatus === "pending"
            ? input.requestedById ?? conversation.requestedById ?? input.userA
            : null,
        updatedAt: new Date(),
      })
      .where(eq(conversations.id, conversation.id))
      .returning();
    conversation = updated ?? conversation;
  }

  await tx
    .insert(conversationMembers)
    .values([
      { conversationId: conversation.id, userId: input.userA },
      { conversationId: conversation.id, userId: input.userB },
    ])
    .onConflictDoNothing();

  const reopenFor = Array.from(
    new Set(
      (input.reopenForUserIds ?? []).filter(
        (userId) => userId === input.userA || userId === input.userB,
      ),
    ),
  );
  if (reopenFor.length) {
    await tx
      .update(conversationMembers)
      .set({ archivedAt: null })
      .where(
        and(
          eq(conversationMembers.conversationId, conversation.id),
          inArray(conversationMembers.userId, reopenFor),
        ),
      );
  }

  return conversation;
}

export async function ensureDirectConversation(
  input: DirectConversationInput,
) {
  return getDatabase().transaction((tx) =>
    ensureDirectConversationInTransaction(tx, input),
  );
}
