import { and, desc, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import { getDatabase } from "@/lib/server/db/client";
import {
  blocks,
  circleMembers,
  follows,
  mediaAssets,
  profiles,
  userPreferences,
  users,
} from "@/lib/server/db/schema";
import { requireProfileAccess } from "@/lib/server/profile-visibility";
import { getRelationshipState } from "@/lib/relationships";
import type {
  SocialGraphListType,
  SocialGraphListViewModel,
} from "@/lib/social-graph";
import { canViewSocialGraphList } from "@/lib/social-graph";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async (): Promise<SocialGraphListViewModel> => {
    const viewer = await requireViewer();
    const { id: ownerUserId } = await params;
    const type = z
      .enum(["following", "followers"])
      .parse(new URL(request.url).searchParams.get("type") ?? "followers") as SocialGraphListType;
    const access = await requireProfileAccess(ownerUserId, viewer.user.id);
    if (!canViewSocialGraphList({
      privacy: access.privacy,
      type,
      owner: access.owner,
      following: access.following,
    })) {
      throw new ApiError(403, "relationship_list_private", "该同学没有公开这份关注列表。");
    }

    const db = getDatabase();
    const edges = type === "following"
      ? await db.select({ userId: follows.followedId, createdAt: follows.createdAt })
          .from(follows)
          .where(eq(follows.followerId, ownerUserId))
          .orderBy(desc(follows.createdAt))
          .limit(100)
      : await db.select({ userId: follows.followerId, createdAt: follows.createdAt })
          .from(follows)
          .where(eq(follows.followedId, ownerUserId))
          .orderBy(desc(follows.createdAt))
          .limit(100);
    const candidateIds = [...new Set(edges.map((edge) => edge.userId))];
    if (!candidateIds.length) return { type, ownerUserId, items: [] };

    const [people, relationshipRows, blockRows, membershipRows, identityMap] = await Promise.all([
      db.select({
        userId: users.id,
        handle: users.handle,
        lifecycleStatus: users.lifecycleStatus,
        nickname: profiles.nickname,
        initials: profiles.initials,
        bio: profiles.bio,
        auditStatus: profiles.auditStatus,
        avatarUrl: mediaAssets.publicUrl,
        privacy: userPreferences.privacy,
      })
        .from(users)
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .leftJoin(userPreferences, eq(userPreferences.userId, users.id))
        .leftJoin(mediaAssets, eq(mediaAssets.id, profiles.avatarMediaId))
        .where(inArray(users.id, candidateIds)),
      db.select({ followerId: follows.followerId, followedId: follows.followedId })
        .from(follows)
        .where(or(
          and(eq(follows.followerId, viewer.user.id), inArray(follows.followedId, candidateIds)),
          and(inArray(follows.followerId, candidateIds), eq(follows.followedId, viewer.user.id)),
        )),
      db.select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
        .from(blocks)
        .where(or(
          and(inArray(blocks.blockerId, [viewer.user.id, ownerUserId]), inArray(blocks.blockedId, candidateIds)),
          and(inArray(blocks.blockerId, candidateIds), inArray(blocks.blockedId, [viewer.user.id, ownerUserId])),
        )),
      db.select({ userId: circleMembers.userId, circleId: circleMembers.circleId })
        .from(circleMembers)
        .where(inArray(circleMembers.userId, [viewer.user.id, ...candidateIds])),
      getPublicIdentitySummary(candidateIds),
    ]);
    const blockedIds = new Set(blockRows.flatMap((row) => [row.blockerId, row.blockedId]).filter((id) => candidateIds.includes(id)));
    const viewerFollowing = new Set(relationshipRows.filter((row) => row.followerId === viewer.user.id).map((row) => row.followedId));
    const followsViewer = new Set(relationshipRows.filter((row) => row.followedId === viewer.user.id).map((row) => row.followerId));
    const viewerCircles = new Set(membershipRows.filter((row) => row.userId === viewer.user.id).map((row) => row.circleId));
    const personById = new Map(people.map((person) => [person.userId, person]));

    const items = edges.flatMap((edge) => {
      const person = personById.get(edge.userId);
      if (!person || person.lifecycleStatus !== "active" || person.auditStatus !== "approved" || blockedIds.has(person.userId)) return [];
      const candidateVisibility = String(person.privacy?.profileVisibility ?? "public");
      const following = viewerFollowing.has(person.userId);
      const candidateVisible = person.userId === viewer.user.id
        || candidateVisibility === "public"
        || (candidateVisibility === "followers" && following);
      if (!candidateVisible) return [];
      const followsYou = followsViewer.has(person.userId);
      const dmPermission = String(person.privacy?.dmPermission ?? "everyone");
      const sharesCircle = membershipRows.some(
        (row) => row.userId === person.userId && viewerCircles.has(row.circleId),
      );
      return [{
        userId: person.userId,
        nickname: person.nickname,
        initials: person.initials,
        handle: person.handle,
        bio: person.bio,
        avatarUrl: person.avatarUrl,
        identityMark: identityMap.get(person.userId) ?? null,
        relationship: getRelationshipState({ following, followsYou }),
        following,
        followsYou,
        canMessage:
          person.userId !== viewer.user.id &&
          (dmPermission === "everyone" ||
            (dmPermission === "following" && followsYou) ||
            (dmPermission === "sameCircle" && sharesCircle)),
      }];
    });
    return { type, ownerUserId, items };
  });
}
