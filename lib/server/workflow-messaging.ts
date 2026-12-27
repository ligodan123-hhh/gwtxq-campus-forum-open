import { eq } from "drizzle-orm";

import type { MessageTaskCardViewModel } from "@/lib/message-center";
import { getDatabase } from "@/lib/server/db/client";
import { conversations, messages } from "@/lib/server/db/schema";
import { ensureDirectConversationInTransaction } from "@/lib/server/direct-conversation-service";

export async function sendWorkflowTaskCard(input: {
  senderId: string;
  recipientId: string;
  task: MessageTaskCardViewModel;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  const conversationId = await db.transaction(async (tx) => {
    const conversation = await ensureDirectConversationInTransaction(tx, {
      userA: input.senderId,
      userB: input.recipientId,
      requestStatus: "accepted",
      reopenForUserIds: [input.senderId, input.recipientId],
    });
    return conversation.id;
  });

  const [message] = await db
    .insert(messages)
    .values({
      conversationId,
      senderId: input.senderId,
      kind: "task",
      body: "",
      metadata: { task: input.task },
      idempotencyKey: input.idempotencyKey,
    })
    .onConflictDoNothing()
    .returning();
  await db
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(eq(conversations.id, conversationId));

  return { conversationId, messageId: message?.id ?? null };
}

export async function sendWorkflowTaskUpdate(input: {
  senderId: string;
  recipientId?: string;
  conversationId?: string | null;
  task: MessageTaskCardViewModel & { workflowId?: string; stage?: string };
  idempotencyKey: string;
}) {
  const db = getDatabase();
  let conversationId = input.conversationId ?? null;
  if (!conversationId) {
    if (!input.recipientId) {
      throw new Error("recipientId is required when conversationId is missing.");
    }
    const direct = await sendWorkflowTaskCard({
      senderId: input.senderId,
      recipientId: input.recipientId,
      task: input.task,
      idempotencyKey: input.idempotencyKey,
    });
    return direct;
  }

  const [message] = await db
    .insert(messages)
    .values({
      conversationId,
      senderId: input.senderId,
      kind: "task",
      body: "",
      metadata: { task: input.task },
      idempotencyKey: input.idempotencyKey,
    })
    .onConflictDoNothing()
    .returning();
  await db
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(eq(conversations.id, conversationId));
  return { conversationId, messageId: message?.id ?? null };
}
