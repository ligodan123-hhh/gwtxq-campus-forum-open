import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { requireConversationMember } from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import { conversationMembers, messages } from "@/lib/server/db/schema";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id } = await params;
    await requireConversationMember(id, viewer.user.id);

    const rawBody = await request.text();
    let body: unknown = {};
    if (rawBody.trim()) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        throw new ApiError(400, "invalid_json", "请求内容不是有效的 JSON。");
      }
    }
    const { messageId: requestedMessageId } = z
      .object({ messageId: z.string().uuid().optional() })
      .parse(body);
    const [message] = requestedMessageId
      ? await getDatabase()
          .select({ id: messages.id })
          .from(messages)
          .where(
            and(
              eq(messages.id, requestedMessageId),
              eq(messages.conversationId, id),
              isNull(messages.deletedAt),
            ),
          )
          .limit(1)
      : await getDatabase()
          .select({ id: messages.id })
          .from(messages)
          .where(and(eq(messages.conversationId, id), isNull(messages.deletedAt)))
          .orderBy(desc(messages.createdAt), desc(messages.id))
          .limit(1);
    if (!message) return { read: false };
    await getDatabase()
      .update(conversationMembers)
      .set({ lastReadMessageId: message.id })
      .where(
        and(
          eq(conversationMembers.conversationId, id),
          eq(conversationMembers.userId, viewer.user.id),
          // A late request from another device must never move the receipt back.
          sql`(
            ${conversationMembers.lastReadMessageId} is null
            or not exists (select 1 from messages previous where previous.id = ${conversationMembers.lastReadMessageId})
            or exists (
              select 1 from messages previous, messages target
              where previous.id = ${conversationMembers.lastReadMessageId}
                and target.id = ${message.id}::uuid
                and (target.created_at, target.id) > (previous.created_at, previous.id)
            )
          )`,
        ),
      );
    return { read: true };
  });
}
