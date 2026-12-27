import { count, desc, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  communityAccounts,
  conversationAccountMembers,
  conversationMembers,
  conversations,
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
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("platform.admin");
    const { id: targetUserId } = await params;
    const grantId = z
      .string()
      .uuid()
      .parse(new URL(request.url).searchParams.get("grantId"));
    await requireStaffPrivacyGrant({
      grantId,
      staffAccountId: staff.staffAccount.id,
      targetUserId,
    });

    const db = getDatabase();
    const [legacyMemberships, accountMemberships] = await Promise.all([
      db
        .select({ conversationId: conversationMembers.conversationId })
        .from(conversationMembers)
        .where(eq(conversationMembers.userId, targetUserId)),
      db
        .select({ conversationId: conversationAccountMembers.conversationId })
        .from(conversationAccountMembers)
        .innerJoin(
          communityAccounts,
          eq(communityAccounts.id, conversationAccountMembers.accountId),
        )
        .where(eq(communityAccounts.userId, targetUserId)),
    ]);
    const conversationIds = [
      ...new Set(
        [...legacyMemberships, ...accountMemberships].map(
          (item) => item.conversationId,
        ),
      ),
    ];
    if (!conversationIds.length) {
      await recordStaffPrivacyAccess({
        grantId,
        staffAccountId: staff.staffAccount.id,
        targetUserId,
        action: "list",
        metadata: { count: 0 },
      });
      return [];
    }

    const [conversationRows, memberRows, accountMemberRows, activityRows] = await Promise.all([
      db
        .select()
        .from(conversations)
        .where(inArray(conversations.id, conversationIds))
        .orderBy(desc(conversations.updatedAt)),
      db
        .select({
          conversationId: conversationMembers.conversationId,
          userId: profiles.userId,
          nickname: profiles.nickname,
        })
        .from(conversationMembers)
        .innerJoin(profiles, eq(profiles.userId, conversationMembers.userId))
        .where(inArray(conversationMembers.conversationId, conversationIds)),
      db
        .select({
          conversationId: conversationAccountMembers.conversationId,
          userId: communityAccounts.userId,
          nickname: profiles.nickname,
        })
        .from(conversationAccountMembers)
        .innerJoin(
          communityAccounts,
          eq(communityAccounts.id, conversationAccountMembers.accountId),
        )
        .innerJoin(profiles, eq(profiles.userId, communityAccounts.userId))
        .where(inArray(conversationAccountMembers.conversationId, conversationIds)),
      db
        .select({
          conversationId: messages.conversationId,
          messageCount: count(),
          lastActivityAt: max(messages.createdAt),
        })
        .from(messages)
        .where(inArray(messages.conversationId, conversationIds))
        .groupBy(messages.conversationId),
    ]);
    const membersByConversation = new Map<
      string,
      Array<{ userId: string; nickname: string }>
    >();
    for (const member of [...memberRows, ...accountMemberRows]) {
      if (!member.userId) continue;
      const values = membersByConversation.get(member.conversationId) ?? [];
      if (!values.some((item) => item.userId === member.userId)) {
        values.push({ userId: member.userId, nickname: member.nickname });
      }
      membersByConversation.set(member.conversationId, values);
    }
    const activityByConversation = new Map(
      activityRows.map((item) => [item.conversationId, item]),
    );
    const result = conversationRows.map((item) => {
      const activity = activityByConversation.get(item.id);
      const participants = membersByConversation.get(item.id) ?? [];
      return {
        id: item.id,
        type: item.type,
        title:
          item.title ||
          participants
            .filter((member) => member.userId !== targetUserId)
            .map((member) => member.nickname)
            .join("、") ||
          "私聊会话",
        requestStatus: item.requestStatus,
        participants,
        messageCount: Number(activity?.messageCount ?? 0),
        lastActivityAt:
          activity?.lastActivityAt?.toISOString() ?? item.updatedAt.toISOString(),
        closedAt: item.closedAt?.toISOString() ?? null,
      };
    });
    await recordStaffPrivacyAccess({
      grantId,
      staffAccountId: staff.staffAccount.id,
      targetUserId,
      action: "list",
      metadata: { count: result.length },
    });
    return result;
  });
}
