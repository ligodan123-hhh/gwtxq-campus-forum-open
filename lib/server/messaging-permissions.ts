import { and, eq, inArray, or } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import { blocks, circleMembers, follows, userPreferences } from "@/lib/server/db/schema";

export async function assertUsersNotBlocked(userA: string, userB: string) {
  const [blocked] = await getDatabase().select({ blockerId: blocks.blockerId }).from(blocks).where(or(
    and(eq(blocks.blockerId, userA), eq(blocks.blockedId, userB)),
    and(eq(blocks.blockerId, userB), eq(blocks.blockedId, userA)),
  )).limit(1);
  if (blocked) throw new ApiError(403, "blocked", "双方存在屏蔽关系，无法发起或继续私信。" );
}

export async function assertCanStartDirectMessage(senderId: string, recipientId: string) {
  await assertUsersNotBlocked(senderId, recipientId);
  const [preferences] = await getDatabase().select({ privacy: userPreferences.privacy }).from(userPreferences).where(eq(userPreferences.userId, recipientId)).limit(1);
  const permission = String(preferences?.privacy?.dmPermission ?? "everyone");
  if (permission === "none") throw new ApiError(403, "dm_disabled", "对方当前不接收新私信。" );
  if (permission === "following") {
    const [relationship] = await getDatabase().select({ id: follows.followedId }).from(follows).where(and(eq(follows.followerId, recipientId), eq(follows.followedId, senderId))).limit(1);
    if (!relationship) throw new ApiError(403, "dm_following_only", "对方只接收自己已关注同学的私信。" );
  }
  if (permission === "sameCircle") {
    const recipientCircles = await getDatabase().select({ circleId: circleMembers.circleId }).from(circleMembers).where(eq(circleMembers.userId, recipientId));
    if (!recipientCircles.length) throw new ApiError(403, "dm_same_circle_only", "对方只接收同圈子成员的私信。" );
    const [shared] = await getDatabase().select({ circleId: circleMembers.circleId }).from(circleMembers).where(and(eq(circleMembers.userId, senderId), inArray(circleMembers.circleId, recipientCircles.map((item) => item.circleId)))).limit(1);
    if (!shared) throw new ApiError(403, "dm_same_circle_only", "对方只接收同圈子成员的私信。" );
  }
}
