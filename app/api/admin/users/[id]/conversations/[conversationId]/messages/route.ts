import { and, desc, eq, lt, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  communityAccounts,
  conversationAccountMembers,
  conversationMembers,
  messages,
  profiles,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import {
  recordStaffPrivacyAccess,
  requireStaffPrivacyGrant,
} from "@/lib/server/staff-privacy-access";

export async function GET(
  request: Request,
  {
    params,
  }: { params: Promise<{ id: string; conversationId: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("platform.admin");
    const { id: targetUserId, conversationId } = await params;
    const search = new URL(request.url).searchParams;
    const grantId = z.string().uuid().parse(search.get("grantId"));
    const cursor = search.get("cursor")
      ? z.string().uuid().parse(search.get("cursor"))
      : null;
    const limit = z.coerce.number().int().min(1).max(50).default(30).parse(
      search.get("limit") ?? undefined,
    );
    await requireStaffPrivacyGrant({
      grantId,
      staffAccountId: staff.staffAccount.id,
      targetUserId,
    });

    const db = getDatabase();
    const [legacyMembership, accountMembership] = await Promise.all([
      db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, conversationId),
            eq(conversationMembers.userId, targetUserId),
          ),
        )
        .limit(1),
      db
        .select({ conversationId: conversationAccountMembers.conversationId })
        .from(conversationAccountMembers)
        .innerJoin(
          communityAccounts,
          eq(communityAccounts.id, conversationAccountMembers.accountId),
        )
        .where(
          and(
            eq(conversationAccountMembers.conversationId, conversationId),
            eq(communityAccounts.userId, targetUserId),
          ),
        )
        .limit(1),
    ]);
    if (!legacyMembership.length && !accountMembership.length) {
      throw new ApiError(
        404,
        "conversation_not_found",
        "该会话不属于指定用户。",
      );
    }

    const [cursorMessage] = cursor
      ? await db
          .select({ id: messages.id, createdAt: messages.createdAt })
          .from(messages)
          .where(
            and(
              eq(messages.id, cursor),
              eq(messages.conversationId, conversationId),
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
      .innerJoin(profiles, eq(profiles.userId, messages.senderId))
      .where(
        and(
          eq(messages.conversationId, conversationId),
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
    const result = page.map(({ message, sender }) => {
      const removed = Boolean(message.deletedAt);
      const recalled = Boolean(message.recalledAt);
      return {
        id: message.id,
        sender: {
          id: message.senderId,
          nickname: sender.nickname,
        },
        kind: message.kind,
        body: removed || recalled ? null : message.body,
        metadata: removed || recalled ? {} : message.metadata,
        auditStatus: message.auditStatus,
        status: removed ? "deleted" : recalled ? "recalled" : "retained",
        recalledAt: message.recalledAt?.toISOString() ?? null,
        deletedAt: message.deletedAt?.toISOString() ?? null,
        createdAt: message.createdAt.toISOString(),
      };
    });
    await recordStaffPrivacyAccess({
      grantId,
      staffAccountId: staff.staffAccount.id,
      targetUserId,
      conversationId,
      action: cursor ? "page" : "open",
      cursor,
      metadata: { count: result.length, hasMore },
    });
    return {
      messages: result,
      nextCursor: hasMore ? page.at(-1)?.message.id ?? null : null,
    };
  });
}
