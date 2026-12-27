import { and, count, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { requireConversationMember } from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import { messageReactions, messages } from "@/lib/server/db/schema";

const schema = z.object({
  emoji: z.enum(["👍", "❤️", "😂", "😮", "😢"]),
});

export async function POST(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ id: string; messageId: string }>;
  },
) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id, messageId } = await params;
    const { emoji } = schema.parse(await request.json());
    await requireConversationMember(id, viewer.user.id);
    const db = getDatabase();
    const [message] = await db
      .select({ id: messages.id, recalledAt: messages.recalledAt })
      .from(messages)
      .where(
        and(
          eq(messages.id, messageId),
          eq(messages.conversationId, id),
        ),
      )
      .limit(1);
    if (!message)
      throw new ApiError(404, "message_not_found", "消息不存在。");
    if (message.recalledAt)
      throw new ApiError(409, "message_recalled", "撤回的消息不能添加回应。");
    const [existing] = await db
      .select()
      .from(messageReactions)
      .where(
        and(
          eq(messageReactions.messageId, messageId),
          eq(messageReactions.userId, viewer.user.id),
          eq(messageReactions.emoji, emoji),
        ),
      )
      .limit(1);
    const reacted = !existing;
    if (existing) {
      await db
        .delete(messageReactions)
        .where(
          and(
            eq(messageReactions.messageId, messageId),
            eq(messageReactions.userId, viewer.user.id),
            eq(messageReactions.emoji, emoji),
          ),
        );
    } else {
      await db.insert(messageReactions).values({
        messageId,
        userId: viewer.user.id,
        emoji,
      });
    }
    const [total] = await db
      .select({ value: count() })
      .from(messageReactions)
      .where(
        and(
          eq(messageReactions.messageId, messageId),
          eq(messageReactions.emoji, emoji),
        ),
      );
    return { messageId, emoji, reacted, count: Number(total?.value ?? 0) };
  });
}
