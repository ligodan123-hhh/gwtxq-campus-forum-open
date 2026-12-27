import { and, eq, or } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import { blocks, follows, userPreferences } from "@/lib/server/db/schema";

export async function requireProfileAccess(targetUserId: string, viewerId?: string) {
  const [preferences] = await getDatabase().select().from(userPreferences).where(eq(userPreferences.userId, targetUserId)).limit(1);
  const privacy = preferences?.privacy ?? {};
  const owner = viewerId === targetUserId;
  if (!owner && viewerId) {
    const [blocked] = await getDatabase().select({ id: blocks.blockerId }).from(blocks).where(or(
      and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, targetUserId)),
      and(eq(blocks.blockerId, targetUserId), eq(blocks.blockedId, viewerId)),
    )).limit(1);
    if (blocked) throw new ApiError(403, "blocked", "双方存在屏蔽关系，无法查看主页。" );
  }
  const visibility = String(privacy.profileVisibility ?? "public");
  let following = false;
  if (!owner && viewerId) {
    const [relationship] = await getDatabase().select({ id: follows.followedId }).from(follows).where(and(eq(follows.followerId, viewerId), eq(follows.followedId, targetUserId))).limit(1);
    following = Boolean(relationship);
  }
  if (!owner && visibility === "private") throw new ApiError(403, "private_profile", "该同学的主页仅自己可见。" );
  if (!owner && visibility === "followers" && !following) throw new ApiError(403, "followers_only", "该同学只向关注者展示主页。" );
  return { privacy, owner, following };
}
