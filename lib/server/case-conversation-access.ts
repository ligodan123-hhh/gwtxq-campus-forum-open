import { and, eq, gt, inArray, isNull } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  messages,
  moderationAuditLogs,
  moderationCases,
  platformAuditLogs,
  staffCaseConversationAccessLogs,
  staffCaseConversationGrants,
} from "@/lib/server/db/schema";

const CASE_CONVERSATION_GRANT_TTL_MS = 10 * 60 * 1_000;

export async function createCaseConversationGrant(input: {
  caseId: string;
  staffAccountId: string;
  staffSessionId: string;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(staffCaseConversationGrants)
      .where(
        eq(staffCaseConversationGrants.idempotencyKey, input.idempotencyKey),
      )
      .limit(1);
    if (existing) {
      if (
        existing.caseId !== input.caseId ||
        existing.staffAccountId !== input.staffAccountId ||
        existing.staffSessionId !== input.staffSessionId ||
        existing.reason !== input.reason
      ) {
        throw new ApiError(
          409,
          "case_conversation_idempotency_conflict",
          "幂等键已用于其他案件访问请求。",
        );
      }
      return existing;
    }

    // moderation_cases.target_id is text while messages.id is uuid; resolve
    // them with parameter lookups (column = parameter casts cleanly) instead of
    // a cross-type column-to-column join, which Postgres rejects.
    const [moderationCase] = await tx
      .select()
      .from(moderationCases)
      .where(eq(moderationCases.id, input.caseId))
      .limit(1);
    if (!moderationCase) {
      throw new ApiError(404, "message_case_not_found", "聊天消息案件不存在。");
    }
    if (moderationCase.targetType !== "message") {
      throw new ApiError(
        400,
        "message_case_required",
        "只有聊天消息案件可以展开相关会话。",
      );
    }
    if (!["open", "in_review"].includes(moderationCase.status)) {
      throw new ApiError(409, "case_closed", "案件已结束，不能继续展开会话。");
    }
    const [reportedMessage] = await tx
      .select()
      .from(messages)
      .where(eq(messages.id, moderationCase.targetId))
      .limit(1);
    if (!reportedMessage) {
      throw new ApiError(
        404,
        "reported_message_not_found",
        "被举报消息不存在或已无法定位会话。",
      );
    }

    const now = new Date();
    const [grant] = await tx
      .insert(staffCaseConversationGrants)
      .values({
        caseId: moderationCase.id,
        conversationId: reportedMessage.conversationId,
        staffAccountId: input.staffAccountId,
        staffSessionId: input.staffSessionId,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        expiresAt: new Date(now.getTime() + CASE_CONVERSATION_GRANT_TTL_MS),
      })
      .returning();
    if (!grant) {
      throw new ApiError(409, "case_conversation_grant_conflict", "授权创建失败，请重试。");
    }
    await tx.insert(staffCaseConversationAccessLogs).values({
      grantId: grant.id,
      caseId: grant.caseId,
      conversationId: grant.conversationId,
      staffAccountId: grant.staffAccountId,
      action: "grant",
      metadata: { reasonLength: input.reason.length },
    });
    await tx.insert(moderationAuditLogs).values({
      caseId: grant.caseId,
      actorStaffId: grant.staffAccountId,
      eventType: "case_conversation_access_granted",
      entityType: "conversation",
      entityId: grant.conversationId,
      detail: {
        grantId: grant.id,
        expiresAt: grant.expiresAt.toISOString(),
        reasonLength: input.reason.length,
      },
      note: "Owner 基于聊天举报案件临时展开相关会话。",
    });
    await tx
      .insert(platformAuditLogs)
      .values({
        actorStaffId: grant.staffAccountId,
        capability: "conversation.evidence.read",
        action: "case_conversation_access.grant",
        targetType: "moderation_case",
        targetId: grant.caseId,
        idempotencyKey: `${input.idempotencyKey}:audit`,
        reason: input.reason,
        metadata: {
          grantId: grant.id,
          conversationId: grant.conversationId,
          reasonLength: input.reason.length,
        },
      })
      .onConflictDoNothing();
    return grant;
  });
}

export async function requireCaseConversationGrant(input: {
  grantId: string;
  caseId: string;
  staffAccountId: string;
  staffSessionId: string;
}) {
  const [row] = await getDatabase()
    .select({
      grant: staffCaseConversationGrants,
      caseStatus: moderationCases.status,
      targetId: moderationCases.targetId,
    })
    .from(staffCaseConversationGrants)
    .innerJoin(
      moderationCases,
      eq(moderationCases.id, staffCaseConversationGrants.caseId),
    )
    .where(
      and(
        eq(staffCaseConversationGrants.id, input.grantId),
        eq(staffCaseConversationGrants.caseId, input.caseId),
        eq(staffCaseConversationGrants.staffAccountId, input.staffAccountId),
        eq(staffCaseConversationGrants.staffSessionId, input.staffSessionId),
        isNull(staffCaseConversationGrants.revokedAt),
        gt(staffCaseConversationGrants.expiresAt, new Date()),
        inArray(moderationCases.status, ["open", "in_review"]),
      ),
    )
    .limit(1);
  if (!row) {
    throw new ApiError(
      403,
      "case_conversation_grant_expired",
      "本案件的会话访问授权不存在、已过期或已随案件结束失效。",
    );
  }
  return { grant: row.grant, targetId: row.targetId };
}

export async function recordCaseConversationPage(input: {
  grantId: string;
  caseId: string;
  conversationId: string;
  staffAccountId: string;
  action: "open" | "page";
  cursor: string | null;
  count: number;
  hasMore: boolean;
}) {
  await getDatabase().insert(staffCaseConversationAccessLogs).values({
    grantId: input.grantId,
    caseId: input.caseId,
    conversationId: input.conversationId,
    staffAccountId: input.staffAccountId,
    action: input.action,
    cursor: input.cursor,
    metadata: { count: input.count, hasMore: input.hasMore },
  });
}
