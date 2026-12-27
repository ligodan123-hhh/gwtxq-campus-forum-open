import { and, eq, isNull } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { requireConversationMember } from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import { messages } from "@/lib/server/db/schema";

// 对标抖音：撤回不设时限（Owner 2026-11-28 选定）。举报/审核案件在创建时
// 已保存目标快照，撤回不影响既有证据链。

export async function POST(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{ id: string; messageId: string }>;
  },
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
    if (!message)
      throw new ApiError(404, "message_not_found", "消息不存在。");
    if (message.senderId !== viewer.user.id)
      throw new ApiError(403, "recall_forbidden", "只能撤回自己发送的消息。");
    if (["system", "task"].includes(message.kind))
      throw new ApiError(409, "recall_unavailable", "系统状态消息不能撤回。");
    if (message.recalledAt)
      return { id: message.id, recalledAt: message.recalledAt.toISOString() };
    const now = new Date();
    const [updated] = await db
      .update(messages)
      .set({ recalledAt: now })
      .where(and(eq(messages.id, messageId), isNull(messages.recalledAt)))
      .returning({ id: messages.id, recalledAt: messages.recalledAt });
    if (!updated)
      throw new ApiError(409, "recall_conflict", "消息状态已经变化。");
    return {
      id: updated.id,
      recalledAt: updated.recalledAt?.toISOString() ?? now.toISOString(),
    };
  });
}
