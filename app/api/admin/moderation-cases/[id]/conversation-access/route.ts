import { and, desc, eq, lt, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  createCaseConversationGrant,
  recordCaseConversationPage,
  requireCaseConversationGrant,
} from "@/lib/server/case-conversation-access";
import { getDatabase } from "@/lib/server/db/client";
import { messages, profiles } from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";

const grantSchema = z.object({
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("platform.admin");
    if (!staff.mfaVerifiedAt) {
      throw new ApiError(
        403,
        "staff_mfa_required",
        "请先完成后台强登录与 MFA 验证。",
      );
    }
    const { id } = await params;
    const input = grantSchema.parse(await request.json());
    await enforceRateLimit({
      key: `case-conversation-access:${staff.staffAccount.id}:${requestIp(request)}`,
      limit: 20,
      windowMs: 15 * 60 * 1_000,
      message: "案件会话访问过于频繁，请稍后再试。",
    });
    const grant = await createCaseConversationGrant({
      caseId: id,
      staffAccountId: staff.staffAccount.id,
      staffSessionId: staff.sessionId,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    });
    return {
      grantId: grant.id,
      caseId: grant.caseId,
      conversationId: grant.conversationId,
      expiresAt: grant.expiresAt.toISOString(),
      scope: "reported_case_conversation" as const,
    };
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("platform.admin");
    const { id } = await params;
    const search = new URL(request.url).searchParams;
    const grantId = z.string().uuid().parse(search.get("grantId"));
    const cursor = search.get("cursor")
      ? z.string().uuid().parse(search.get("cursor"))
      : null;
    const limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(50)
      .default(30)
      .parse(search.get("limit") ?? undefined);
    const { grant, targetId } = await requireCaseConversationGrant({
      grantId,
      caseId: id,
      staffAccountId: staff.staffAccount.id,
      staffSessionId: staff.sessionId,
    });
    const db = getDatabase();
    const [cursorMessage] = cursor
      ? await db
          .select({ id: messages.id, createdAt: messages.createdAt })
          .from(messages)
          .where(
            and(
              eq(messages.id, cursor),
              eq(messages.conversationId, grant.conversationId),
            ),
          )
          .limit(1)
      : [];
    if (cursor && !cursorMessage) {
      throw new ApiError(400, "invalid_cursor", "消息游标无效。");
    }
    const rows = await db
      .select({ message: messages, sender: profiles })
      .from(messages)
      .leftJoin(profiles, eq(profiles.userId, messages.senderId))
      .where(
        and(
          eq(messages.conversationId, grant.conversationId),
          cursorMessage
            ? or(
                lt(messages.createdAt, cursorMessage.createdAt),
                and(
                  eq(messages.createdAt, cursorMessage.createdAt),
                  lt(messages.id, cursorMessage.id),
                ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const result = page.map(({ message, sender }) => ({
      id: message.id,
      sender: { id: message.senderId, nickname: sender?.nickname ?? "未知用户" },
      kind: message.kind,
      body:
        message.deletedAt || message.recalledAt ? null : message.body,
      auditStatus: message.auditStatus,
      status: message.deletedAt
        ? ("deleted" as const)
        : message.recalledAt
          ? ("recalled" as const)
          : ("retained" as const),
      reported: message.id === targetId,
      createdAt: message.createdAt.toISOString(),
    }));
    await recordCaseConversationPage({
      grantId: grant.id,
      caseId: id,
      conversationId: grant.conversationId,
      staffAccountId: staff.staffAccount.id,
      action: cursor ? "page" : "open",
      cursor,
      count: result.length,
      hasMore,
    });
    return {
      messages: result,
      nextCursor: hasMore ? page.at(-1)?.message.id ?? null : null,
      expiresAt: grant.expiresAt.toISOString(),
      privacyNotice:
        "仅限当前举报案件关联会话；每次打开和翻页均记录元数据审计，不复制私信正文。",
    };
  });
}
