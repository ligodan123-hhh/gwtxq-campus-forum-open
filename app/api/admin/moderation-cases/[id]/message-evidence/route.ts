import { and, asc, desc, eq, gt, lt, ne } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  messages,
  moderationCases,
  profiles,
} from "@/lib/server/db/schema";
import {
  recordPlatformAudit,
  requirePlatformCapability,
} from "@/lib/server/management-authorization";

type MessageEvidenceRow = {
  id: string;
  senderId: string;
  senderName: string;
  body: string;
  kind: string;
  createdAt: string;
  reported: boolean;
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requirePlatformCapability(
      "conversation.evidence.read",
    );
    const { id } = await params;
    const db = getDatabase();
    const [moderationCase] = await db
      .select()
      .from(moderationCases)
      .where(eq(moderationCases.id, id))
      .limit(1);
    if (!moderationCase)
      throw new ApiError(404, "case_not_found", "治理案件不存在。");
    if (moderationCase.targetType !== "message") {
      throw new ApiError(
        400,
        "message_case_required",
        "只有聊天消息案件可以读取有限上下文。",
      );
    }
    const isOwner = viewer.staffAccount.role === "owner";
    const assignee =
      moderationCase.assignedStaffId ?? moderationCase.assignedTo;
    if (!isOwner && assignee !== viewer.staffAccount.id) {
      throw new ApiError(
        403,
        "case_assignment_required",
        "请先领取该案件，再查看被举报消息的有限上下文。",
      );
    }
    const [target] = await db
      .select({ message: messages, sender: profiles })
      .from(messages)
      .innerJoin(profiles, eq(profiles.userId, messages.senderId))
      .where(eq(messages.id, moderationCase.targetId))
      .limit(1);
    if (!target)
      throw new ApiError(404, "message_not_found", "被举报消息已不存在。");

    const [previous, following] = await Promise.all([
      db
        .select({ message: messages, sender: profiles })
        .from(messages)
        .innerJoin(profiles, eq(profiles.userId, messages.senderId))
        .where(
          and(
            eq(messages.conversationId, target.message.conversationId),
            lt(messages.createdAt, target.message.createdAt),
            ne(messages.id, target.message.id),
          ),
        )
        .orderBy(desc(messages.createdAt))
        .limit(3),
      db
        .select({ message: messages, sender: profiles })
        .from(messages)
        .innerJoin(profiles, eq(profiles.userId, messages.senderId))
        .where(
          and(
            eq(messages.conversationId, target.message.conversationId),
            gt(messages.createdAt, target.message.createdAt),
            ne(messages.id, target.message.id),
          ),
        )
        .orderBy(asc(messages.createdAt))
        .limit(3),
    ]);

    const mapRow = (
      row: (typeof previous)[number] | typeof target,
      reported: boolean,
    ): MessageEvidenceRow => ({
      id: row.message.id,
      senderId: row.message.senderId,
      senderName: row.sender.nickname,
      body: row.message.body,
      kind: row.message.kind,
      createdAt: row.message.createdAt.toISOString(),
      reported,
    });
    await recordPlatformAudit({
      actorId: viewer.staffAccount.id,
      capability: "conversation.evidence.read",
      action: "conversation_evidence.viewed",
      targetType: "moderation_case",
      targetId: moderationCase.id,
      reason: "处理被举报聊天消息",
      metadata: {
        messageId: target.message.id,
        contextCount: previous.length + following.length + 1,
      },
    });
    return {
      caseId: moderationCase.id,
      conversationId: target.message.conversationId,
      messages: [
        ...previous.reverse().map((row) => mapRow(row, false)),
        mapRow(target, true),
        ...following.map((row) => mapRow(row, false)),
      ],
      privacyNotice:
        "仅展示被举报消息前后各三条上下文；本次查看已经写入平台审计记录。",
    };
  });
}
