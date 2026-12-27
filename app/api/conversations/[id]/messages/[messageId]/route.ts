import { and, eq, isNull } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { requireConversationMember } from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import { messages } from "@/lib/server/db/schema";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; messageId: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id, messageId } = await params;
    await requireConversationMember(id, viewer.user.id);
    const db = getDatabase();
    const [message] = await db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.id, messageId),
          eq(messages.conversationId, id),
          isNull(messages.deletedAt),
        ),
      )
      .limit(1);
    if (!message) throw new ApiError(404, "message_not_found", "消息不存在。");
    if (message.senderId !== viewer.user.id)
      throw new ApiError(403, "delete_forbidden", "只能删除自己发送的消息。");
    if (["system", "task"].includes(message.kind))
      throw new ApiError(409, "delete_unavailable", "系统状态消息不能删除。");
    if (message.recalledAt)
      throw new ApiError(409, "delete_unavailable", "已撤回的消息不能删除。");
    const now = new Date();
    const [updated] = await db
      .update(messages)
      .set({ deletedAt: now })
      .where(and(eq(messages.id, messageId), isNull(messages.deletedAt)))
      .returning({ id: messages.id, deletedAt: messages.deletedAt });
    if (!updated) throw new ApiError(409, "delete_conflict", "消息状态已经变化。");
    return { id: updated.id, deletedAt: updated.deletedAt?.toISOString() ?? now.toISOString() };
  });
}
