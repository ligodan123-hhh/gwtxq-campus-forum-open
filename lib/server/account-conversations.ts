import { and, eq, inArray, isNull, or } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { resolveActingAccount } from "@/lib/server/community-accounts";
import { getDatabase } from "@/lib/server/db/client";
import {
  accountBlocks,
  accountFollows,
  circleMembers,
  communityAccounts,
  conversationAccountMembers,
  conversationMembers,
  conversations,
  organizationMembers,
  organizations,
  userPreferences,
} from "@/lib/server/db/schema";
import { assertUsersNotBlocked } from "@/lib/server/messaging-permissions";

function accountPairKey(left: string, right: string) {
  return `account:${[left, right].sort().join(":")}`;
}

export async function assertAccountsNotBlocked(leftId: string, rightId: string) {
  const [blocked] = await getDatabase()
    .select({ id: accountBlocks.blockerAccountId })
    .from(accountBlocks)
    .where(
      or(
        and(
          eq(accountBlocks.blockerAccountId, leftId),
          eq(accountBlocks.blockedAccountId, rightId),
        ),
        and(
          eq(accountBlocks.blockerAccountId, rightId),
          eq(accountBlocks.blockedAccountId, leftId),
        ),
      ),
    )
    .limit(1);
  if (blocked)
    throw new ApiError(403, "account_blocked", "存在拉黑关系，无法继续私信。");
}

async function accountInboxUsers(account: typeof communityAccounts.$inferSelect) {
  if (account.kind === "person" && account.userId) return [account.userId];
  if (!account.organizationId) return [];
  return (
    await getDatabase()
      .select({ userId: organizationMembers.userId })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
      .where(
        and(
          eq(organizationMembers.organizationId, account.organizationId),
          inArray(organizationMembers.role, ["owner", "admin"]),
          eq(organizations.status, "active"),
          isNull(organizations.deletedAt),
        ),
      )
  ).map((item) => item.userId);
}

export async function ensureAccountDirectConversation(input: {
  viewerId: string;
  actingAccountId?: string | null;
  targetAccountId: string;
}) {
  const db = getDatabase();
  const actor = await resolveActingAccount({
    viewerId: input.viewerId,
    actingAccountId: input.actingAccountId,
    capability: "manage_inbox",
  });
  if (actor.id === input.targetAccountId)
    throw new ApiError(400, "invalid_target", "不能给自己的账号发私信。");
  const [target] = await db
    .select()
    .from(communityAccounts)
    .where(
      and(
        eq(communityAccounts.id, input.targetAccountId),
        eq(communityAccounts.status, "active"),
      ),
    )
    .limit(1);
  if (!target)
    throw new ApiError(404, "account_not_found", "目标账号不存在或当前不可联系。");
  await assertAccountsNotBlocked(actor.id, target.id);

  const key = accountPairKey(actor.id, target.id);
  const [existing] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.dmPairKey, key))
    .limit(1);
  if (existing?.requestStatus === "rejected") {
    throw new ApiError(
      403,
      "message_request_rejected",
      "对方已拒绝这次消息请求，暂时不能再次发起。",
    );
  }
  const [targetFollowsActor] = await db
    .select({ id: accountFollows.followedAccountId })
    .from(accountFollows)
    .where(
      and(
        eq(accountFollows.followerAccountId, target.id),
        eq(accountFollows.followedAccountId, actor.id),
      ),
    )
    .limit(1);
  const initialRequestStatus = targetFollowsActor ? "accepted" : "pending";
  const actorAccount = (
    await db
      .select()
      .from(communityAccounts)
      .where(eq(communityAccounts.id, actor.id))
      .limit(1)
  )[0];
  if (!actorAccount)
    throw new ApiError(404, "account_not_found", "发布私信的账号不存在。");
  const [actorUsers, targetUsers] = await Promise.all([
    accountInboxUsers(actorAccount),
    accountInboxUsers(target),
  ]);
  if (!targetUsers.length)
    throw new ApiError(409, "inbox_unavailable", "目标账号暂时没有可接收私信的负责人。");
  if (actorAccount.kind === "person" && actorAccount.userId && target.userId) {
    await assertUsersNotBlocked(actorAccount.userId, target.userId);
  }
  if (target.kind === "person" && target.userId) {
    const [preferences] = await db
      .select({ privacy: userPreferences.privacy })
      .from(userPreferences)
      .where(eq(userPreferences.userId, target.userId))
      .limit(1);
    const permission = String(preferences?.privacy?.dmPermission ?? "everyone");
    if (permission === "none")
      throw new ApiError(403, "dm_disabled", "对方当前不接收新私信。");
    if (permission === "following" && !targetFollowsActor)
      throw new ApiError(
        403,
        "dm_following_only",
        "对方只接收自己已关注账号的私信。",
      );
    if (permission === "sameCircle") {
      const recipientCircles = await db
        .select({ circleId: circleMembers.circleId })
        .from(circleMembers)
        .where(eq(circleMembers.userId, target.userId));
      const [sharedCircle] = recipientCircles.length
        ? await db
            .select({ circleId: circleMembers.circleId })
            .from(circleMembers)
            .where(
              and(
                inArray(circleMembers.userId, actorUsers),
                inArray(
                  circleMembers.circleId,
                  recipientCircles.map((item) => item.circleId),
                ),
              ),
            )
            .limit(1)
        : [];
      if (!sharedCircle)
        throw new ApiError(
          403,
          "dm_same_circle_only",
          "对方只接收同圈子成员的私信。",
        );
    }
  }

  const conversation = await db.transaction(async (tx) => {
    let current =
      existing ??
      (
        await tx
          .insert(conversations)
          .values({
            type: "dm",
            dmPairKey: key,
            requestStatus: initialRequestStatus,
            requestedById:
              initialRequestStatus === "pending" ? input.viewerId : null,
            requestedByAccountId:
              initialRequestStatus === "pending" ? actor.id : null,
          })
          .onConflictDoNothing()
          .returning()
      )[0] ??
      (
        await tx
          .select()
          .from(conversations)
          .where(eq(conversations.dmPairKey, key))
          .limit(1)
      )[0];
    if (!current) throw new Error("account_conversation_not_created");
    if (current.requestStatus === "pending" && initialRequestStatus === "accepted") {
      [current] = await tx
        .update(conversations)
        .set({ requestStatus: "accepted", closedAt: null, updatedAt: new Date() })
        .where(eq(conversations.id, current.id))
        .returning();
    }
    await tx
      .insert(conversationAccountMembers)
      .values([
        { conversationId: current.id, accountId: actor.id, addedByUserId: input.viewerId },
        { conversationId: current.id, accountId: target.id, addedByUserId: input.viewerId },
      ])
      .onConflictDoNothing();
    await tx
      .insert(conversationMembers)
      .values(
        [...new Set([...actorUsers, ...targetUsers])].map((userId) => ({
          conversationId: current.id,
          userId,
        })),
      )
      .onConflictDoNothing();
    await tx
      .update(conversationMembers)
      .set({ archivedAt: null })
      .where(
        and(
          eq(conversationMembers.conversationId, current.id),
          eq(conversationMembers.userId, input.viewerId),
        ),
      );
    return current;
  });
  return {
    id: conversation.id,
    existing: Boolean(existing),
    requestStatus: conversation.requestStatus,
    actingAccountId: actor.id,
  };
}
