import { and, eq, inArray, or } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import {
  getDatabase,
  withDatabaseReadRetry,
} from "@/lib/server/db/client";
import {
  accountBlocks,
  accountFollows,
  blocks,
  circleMembers,
  communityAccounts,
  follows,
  notifications,
  profiles,
  userPreferences,
} from "@/lib/server/db/schema";

export type PersonRelationshipAction = "follow" | "unfollow" | "block" | "unblock";

export async function ensurePersonAccountId(userId: string) {
  const db = getDatabase();
  await db.insert(communityAccounts).values({ kind: "person", userId }).onConflictDoNothing();
  const [account] = await db.select({ id: communityAccounts.id }).from(communityAccounts).where(and(eq(communityAccounts.kind, "person"), eq(communityAccounts.userId, userId))).limit(1);
  if (!account) throw new ApiError(500, "person_account_missing", "个人账号主体不存在。");
  return account.id;
}

async function assertFollowAllowed(viewerId: string, targetUserId: string) {
  const db = getDatabase();
  const [blocked] = await db.select({ id: blocks.blockerId }).from(blocks).where(or(and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, targetUserId)), and(eq(blocks.blockerId, targetUserId), eq(blocks.blockedId, viewerId)))).limit(1);
  if (blocked) throw new ApiError(403, "blocked", "屏蔽关系存在，无法关注。" );
  const [preferences] = await db.select({ privacy: userPreferences.privacy }).from(userPreferences).where(eq(userPreferences.userId, targetUserId)).limit(1);
  const permission = String(preferences?.privacy?.followPermission ?? "everyone");
  if (permission === "none") throw new ApiError(403, "follow_disabled", "对方当前不接受新的关注。" );
  if (permission === "sameCircle") {
    const targetCircles = await db.select({ circleId: circleMembers.circleId }).from(circleMembers).where(eq(circleMembers.userId, targetUserId));
    const [shared] = targetCircles.length
      ? await db.select({ circleId: circleMembers.circleId }).from(circleMembers).where(and(eq(circleMembers.userId, viewerId), inArray(circleMembers.circleId, targetCircles.map((item) => item.circleId)))).limit(1)
      : [];
    if (!shared) throw new ApiError(403, "follow_same_circle_only", "对方只接受同圈子成员关注。" );
  }
}

export async function mutatePersonRelationship(input: {
  viewerId: string;
  targetUserId: string;
  action: PersonRelationshipAction;
  actorNickname?: string | null;
}) {
  if (input.viewerId === input.targetUserId) throw new ApiError(400, "own_profile", "不能对自己执行该操作。" );
  const db = getDatabase();
  const [target] = await db.select({ id: profiles.userId }).from(profiles).where(eq(profiles.userId, input.targetUserId)).limit(1);
  if (!target) throw new ApiError(404, "not_found", "用户不存在。" );
  if (input.action === "follow") await assertFollowAllowed(input.viewerId, input.targetUserId);
  const [actorAccountId, targetAccountId] = await Promise.all([
    ensurePersonAccountId(input.viewerId),
    ensurePersonAccountId(input.targetUserId),
  ]);
  await db.transaction(async (tx) => {
    if (input.action === "follow") {
      await tx.insert(follows).values({ followerId: input.viewerId, followedId: input.targetUserId }).onConflictDoNothing();
      await tx.insert(accountFollows).values({ followerAccountId: actorAccountId, followedAccountId: targetAccountId, operatedByUserId: input.viewerId }).onConflictDoNothing();
      await tx.insert(notifications).values({ recipientId: input.targetUserId, actorId: input.viewerId, category: "social", eventKey: `follow:${input.viewerId}:${input.targetUserId}`, entityType: "profile", entityId: input.viewerId, title: "关注了你", body: "" }).onConflictDoNothing();
    }
    if (input.action === "unfollow") {
      await tx.delete(follows).where(and(eq(follows.followerId, input.viewerId), eq(follows.followedId, input.targetUserId)));
      await tx.delete(accountFollows).where(and(eq(accountFollows.followerAccountId, actorAccountId), eq(accountFollows.followedAccountId, targetAccountId)));
    }
    if (input.action === "block") {
      await tx.insert(blocks).values({ blockerId: input.viewerId, blockedId: input.targetUserId }).onConflictDoNothing();
      await tx.insert(accountBlocks).values({ blockerAccountId: actorAccountId, blockedAccountId: targetAccountId, operatedByUserId: input.viewerId }).onConflictDoNothing();
      await tx.delete(follows).where(or(and(eq(follows.followerId, input.viewerId), eq(follows.followedId, input.targetUserId)), and(eq(follows.followerId, input.targetUserId), eq(follows.followedId, input.viewerId))));
      await tx.delete(accountFollows).where(or(and(eq(accountFollows.followerAccountId, actorAccountId), eq(accountFollows.followedAccountId, targetAccountId)), and(eq(accountFollows.followerAccountId, targetAccountId), eq(accountFollows.followedAccountId, actorAccountId))));
    }
    if (input.action === "unblock") {
      await tx.delete(blocks).where(and(eq(blocks.blockerId, input.viewerId), eq(blocks.blockedId, input.targetUserId)));
      await tx.delete(accountBlocks).where(and(eq(accountBlocks.blockerAccountId, actorAccountId), eq(accountBlocks.blockedAccountId, targetAccountId)));
    }
  });
  return {
    following: input.action === "follow",
    blocked: input.action === "block",
    actorAccountId,
    targetAccountId,
  };
}

export async function reconcilePersonRelationshipMirrors(options: { apply: boolean }) {
  const db = getDatabase();
  const [userAccounts, legacyFollows, legacyBlocks, mirrorFollows, mirrorBlocks] =
    await withDatabaseReadRetry(() =>
      Promise.all([
        db
          .select({ id: communityAccounts.id, userId: communityAccounts.userId })
          .from(communityAccounts)
          .where(eq(communityAccounts.kind, "person")),
        db.select().from(follows),
        db.select().from(blocks),
        db.select().from(accountFollows),
        db.select().from(accountBlocks),
      ]),
    );
  const accountByUser = new Map(userAccounts.flatMap((item) => item.userId ? [[item.userId, item.id] as const] : []));
  const userByAccount = new Map(userAccounts.flatMap((item) => item.userId ? [[item.id, item.userId] as const] : []));
  const expectedFollows = new Set(legacyFollows.flatMap((item) => {
    const left = accountByUser.get(item.followerId); const right = accountByUser.get(item.followedId);
    return left && right ? [`${left}:${right}`] : [];
  }));
  const expectedBlocks = new Set(legacyBlocks.flatMap((item) => {
    const left = accountByUser.get(item.blockerId); const right = accountByUser.get(item.blockedId);
    return left && right ? [`${left}:${right}`] : [];
  }));
  const actualFollows = new Set(mirrorFollows.filter((item) => userByAccount.has(item.followerAccountId) && userByAccount.has(item.followedAccountId)).map((item) => `${item.followerAccountId}:${item.followedAccountId}`));
  const actualBlocks = new Set(mirrorBlocks.filter((item) => userByAccount.has(item.blockerAccountId) && userByAccount.has(item.blockedAccountId)).map((item) => `${item.blockerAccountId}:${item.blockedAccountId}`));
  const missingFollows = [...expectedFollows].filter((item) => !actualFollows.has(item));
  const extraFollows = [...actualFollows].filter((item) => !expectedFollows.has(item));
  const missingBlocks = [...expectedBlocks].filter((item) => !actualBlocks.has(item));
  const extraBlocks = [...actualBlocks].filter((item) => !expectedBlocks.has(item));
  if (options.apply) {
    await db.transaction(async (tx) => {
      for (const key of missingFollows) {
        const [followerAccountId, followedAccountId] = key.split(":");
        const operatedByUserId = userByAccount.get(followerAccountId)!;
        await tx.insert(accountFollows).values({ followerAccountId, followedAccountId, operatedByUserId }).onConflictDoNothing();
      }
      for (const key of extraFollows) {
        const [followerAccountId, followedAccountId] = key.split(":");
        await tx.delete(accountFollows).where(and(eq(accountFollows.followerAccountId, followerAccountId), eq(accountFollows.followedAccountId, followedAccountId)));
      }
      for (const key of missingBlocks) {
        const [blockerAccountId, blockedAccountId] = key.split(":");
        const operatedByUserId = userByAccount.get(blockerAccountId)!;
        await tx.insert(accountBlocks).values({ blockerAccountId, blockedAccountId, operatedByUserId }).onConflictDoNothing();
      }
      for (const key of extraBlocks) {
        const [blockerAccountId, blockedAccountId] = key.split(":");
        await tx.delete(accountBlocks).where(and(eq(accountBlocks.blockerAccountId, blockerAccountId), eq(accountBlocks.blockedAccountId, blockedAccountId)));
      }
    });
  }
  const driftFound = Boolean(
    missingFollows.length ||
      extraFollows.length ||
      missingBlocks.length ||
      extraBlocks.length,
  );
  return {
    authority: "follows/blocks",
    apply: options.apply,
    missingFollows: missingFollows.length,
    extraFollows: extraFollows.length,
    missingBlocks: missingBlocks.length,
    extraBlocks: extraBlocks.length,
    driftFound,
    consistent: options.apply ? true : !driftFound,
  };
}
