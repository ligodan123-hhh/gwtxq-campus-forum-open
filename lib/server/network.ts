import { and, count, desc, eq, gt, inArray, isNull, ne } from "drizzle-orm";

import type {
  NetworkContactPreference,
  NetworkContactViewModel,
  NetworkRecommendation,
  NetworkRecommendations,
  NetworkReasonKey,
} from "@/lib/network";
import { sortNetworkContacts } from "@/lib/network";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  blocks,
  circleMembers,
  circles,
  communityAccounts,
  contactPreferences,
  follows,
  mediaAssets,
  posts,
  profiles,
  users,
} from "@/lib/server/db/schema";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import {
  publicIdentityAccessStatus,
  type IdentityMarkViewModel,
} from "@/lib/identity-recognition";

const RECENT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const GROUP_LIMIT = 10;

type ProfileRow = {
  profile: typeof profiles.$inferSelect;
  user: typeof users.$inferSelect;
};

type StatTuple = { posts: number; followers: number };

async function hydrateProfiles(
  db: ReturnType<typeof getDatabase>,
  userIds: string[],
): Promise<Map<string, ProfileRow>> {
  if (!userIds.length) return new Map();
  const rows = await db
    .select({ profile: profiles, user: users })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(inArray(profiles.userId, userIds));
  return new Map(rows.map((row) => [row.profile.userId, row]));
}

async function hydrateStats(
  db: ReturnType<typeof getDatabase>,
  userIds: string[],
): Promise<Map<string, StatTuple>> {
  const result = new Map<string, StatTuple>();
  if (!userIds.length) return result;
  const postRows = await db
    .select({ userId: posts.authorId, value: count() })
    .from(posts)
    .where(
      and(
        eq(posts.auditStatus, "approved"),
        eq(posts.visibility, "public"),
        isNull(posts.deletedAt),
        inArray(posts.authorId, userIds),
      ),
    )
    .groupBy(posts.authorId);
  const followerRows = await db
    .select({ userId: follows.followedId, value: count() })
    .from(follows)
    .where(inArray(follows.followedId, userIds))
    .groupBy(follows.followedId);
  const postMap = new Map(postRows.map((row) => [row.userId, Number(row.value)]));
  const followerMap = new Map(
    followerRows.map((row) => [row.userId, Number(row.value)]),
  );
  for (const id of userIds) {
    result.set(id, {
      posts: postMap.get(id) ?? 0,
      followers: followerMap.get(id) ?? 0,
    });
  }
  return result;
}

function toRecommendation(
  row: ProfileRow,
  stats: StatTuple | undefined,
  meta: { reasonKey: NetworkReasonKey; reason: string; metric: number },
  verified: boolean,
): NetworkRecommendation {
  return {
    userId: row.profile.userId,
    handle: row.user.handle,
    nickname: row.profile.nickname,
    initials: row.profile.initials,
    bio: row.profile.bio,
    college: row.profile.college,
    major: row.profile.major,
    year: row.profile.year,
    campusVerified: verified,
    reason: meta.reason,
    reasonKey: meta.reasonKey,
    metric: meta.metric,
    stats: stats ?? { posts: 0, followers: 0 },
    viewer: { following: false },
  };
}

export async function getNetworkRecommendations(
  viewerId: string,
): Promise<NetworkRecommendations> {
  const db = getDatabase();

  const recommendationIdentities = new Map<
    string,
    IdentityMarkViewModel | null
  >();

  async function identityFor(userIds: string[]) {
    const missing = userIds.filter((id) => !recommendationIdentities.has(id));
    if (missing.length) {
      const resolved = await getPublicIdentitySummary(missing);
      for (const [id, mark] of resolved) recommendationIdentities.set(id, mark);
    }
    return recommendationIdentities;
  }

  const myFollowingRows = await db
    .select({ id: follows.followedId })
    .from(follows)
    .where(eq(follows.followerId, viewerId));
  const myFollowingIds = new Set(myFollowingRows.map((row) => row.id));

  const [blockedRows, blockedMeRows] = await Promise.all([
    db
      .select({ id: blocks.blockedId })
      .from(blocks)
      .where(eq(blocks.blockerId, viewerId)),
    db
      .select({ id: blocks.blockerId })
      .from(blocks)
      .where(eq(blocks.blockedId, viewerId)),
  ]);
  const excludedIds = new Set<string>([
    viewerId,
    ...blockedRows.map((row) => row.id),
    ...blockedMeRows.map((row) => row.id),
  ]);

  function isExcluded(id: string) {
    return excludedIds.has(id) || myFollowingIds.has(id);
  }

  // 1. 可能认识：我关注的人也关注了谁
  const mutual: NetworkRecommendation[] = [];
  if (myFollowingIds.size > 0) {
    const secondDegreeRows = await db
      .select({ candidateId: follows.followedId })
      .from(follows)
      .where(
        and(
          inArray(follows.followerId, [...myFollowingIds]),
          ne(follows.followedId, viewerId),
        ),
      );
    const counts = new Map<string, number>();
    for (const row of secondDegreeRows) {
      if (isExcluded(row.candidateId)) continue;
      counts.set(row.candidateId, (counts.get(row.candidateId) ?? 0) + 1);
    }
    const topMutualIds = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, GROUP_LIMIT)
      .map(([id]) => id);
    if (topMutualIds.length) {
      const [profileMap, statMap, identityMap] = await Promise.all([
        hydrateProfiles(db, topMutualIds),
        hydrateStats(db, topMutualIds),
        identityFor(topMutualIds),
      ]);
      for (const id of topMutualIds) {
        const row = profileMap.get(id);
        if (!row) continue;
        mutual.push(
          toRecommendation(row, statMap.get(id), {
            reasonKey: "mutual",
            reason: `你们有 ${counts.get(id)} 位共同关注`,
            metric: counts.get(id) ?? 0,
          }, Boolean(identityMap.get(id))),
        );
      }
    }
  }

  // 2. 同圈子同学
  const circle: NetworkRecommendation[] = [];
  const myCircleRows = await db
    .select({ circleId: circleMembers.circleId })
    .from(circleMembers)
    .where(eq(circleMembers.userId, viewerId));
  if (myCircleRows.length) {
    const myCircleIds = myCircleRows.map((row) => row.circleId);
    const circleMateRows = await db
      .select({
        userId: circleMembers.userId,
        circleName: circles.name,
      })
      .from(circleMembers)
      .innerJoin(circles, eq(circles.id, circleMembers.circleId))
      .where(inArray(circleMembers.circleId, myCircleIds));
    const circleMateMap = new Map<string, string>();
    for (const row of circleMateRows) {
      if (isExcluded(row.userId)) continue;
      if (!circleMateMap.has(row.userId)) {
        circleMateMap.set(row.userId, row.circleName);
      }
    }
    const topCircleIds = [...circleMateMap.keys()].slice(0, GROUP_LIMIT);
    if (topCircleIds.length) {
      const [profileMap, statMap, identityMap] = await Promise.all([
        hydrateProfiles(db, topCircleIds),
        hydrateStats(db, topCircleIds),
        identityFor(topCircleIds),
      ]);
      for (const id of topCircleIds) {
        const row = profileMap.get(id);
        if (!row) continue;
        circle.push(
          toRecommendation(row, statMap.get(id), {
            reasonKey: "circle",
            reason: `同在「${circleMateMap.get(id)}」`,
            metric: 1,
          }, Boolean(identityMap.get(id))),
        );
      }
    }
  }

  // 3. 活跃同学：最近 14 天发过公开帖子
  const alreadyShown = new Set<string>([
    ...mutual.map((item) => item.userId),
    ...circle.map((item) => item.userId),
  ]);
  const active: NetworkRecommendation[] = [];
  const recentPostRows = await db
    .select({ authorId: posts.authorId, createdAt: posts.createdAt })
    .from(posts)
    .where(
      and(
        eq(posts.auditStatus, "approved"),
        eq(posts.visibility, "public"),
        isNull(posts.deletedAt),
        gt(posts.createdAt, new Date(Date.now() - RECENT_WINDOW_MS)),
      ),
    )
    .orderBy(desc(posts.createdAt))
    .limit(80);
  const activeIds: string[] = [];
  for (const row of recentPostRows) {
    if (isExcluded(row.authorId)) continue;
    if (alreadyShown.has(row.authorId)) continue;
    if (activeIds.includes(row.authorId)) continue;
    activeIds.push(row.authorId);
    if (activeIds.length >= GROUP_LIMIT) break;
  }
  if (activeIds.length) {
    const [profileMap, statMap, identityMap] = await Promise.all([
      hydrateProfiles(db, activeIds),
      hydrateStats(db, activeIds),
      identityFor(activeIds),
    ]);
    for (const id of activeIds) {
      const row = profileMap.get(id);
      if (!row) continue;
      active.push(
        toRecommendation(row, statMap.get(id), {
          reasonKey: "active",
          reason: "最近活跃",
          metric: 0,
        }, Boolean(identityMap.get(id))),
      );
    }
  }

  return {
    mutual,
    circle,
    active,
    followingCount: myFollowingIds.size,
  };
}

export async function getNetworkContacts(
  viewerId: string,
): Promise<NetworkContactViewModel[]> {
  const db = getDatabase();
  const rows = await db
    .select({
      profile: profiles,
      user: users,
      preference: contactPreferences,
      accountId: communityAccounts.id,
      avatarUrl: mediaAssets.publicUrl,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followedId))
    .innerJoin(profiles, eq(profiles.userId, follows.followedId))
    .leftJoin(communityAccounts, eq(communityAccounts.userId, follows.followedId))
    .leftJoin(
      contactPreferences,
      and(
        eq(contactPreferences.viewerId, viewerId),
        eq(contactPreferences.contactUserId, follows.followedId),
      ),
    )
    .leftJoin(mediaAssets, eq(mediaAssets.id, profiles.avatarMediaId))
    .where(
      and(
        eq(follows.followerId, viewerId),
        eq(profiles.auditStatus, "approved"),
      ),
    );

  const contactIds = rows.map((row) => row.user.id);
  if (!contactIds.length) return [];

  const [blockedRows, blockedMeRows, mutualRows, identities] =
    await Promise.all([
      db
        .select({ id: blocks.blockedId })
        .from(blocks)
        .where(
          and(
            eq(blocks.blockerId, viewerId),
            inArray(blocks.blockedId, contactIds),
          ),
        ),
      db
        .select({ id: blocks.blockerId })
        .from(blocks)
        .where(
          and(
            eq(blocks.blockedId, viewerId),
            inArray(blocks.blockerId, contactIds),
          ),
        ),
      db
        .select({ id: follows.followerId })
        .from(follows)
        .where(
          and(
            eq(follows.followedId, viewerId),
            inArray(follows.followerId, contactIds),
          ),
        ),
      getPublicIdentitySummary(contactIds),
    ]);
  const excluded = new Set([
    ...blockedRows.map((row) => row.id),
    ...blockedMeRows.map((row) => row.id),
  ]);
  const mutual = new Set(mutualRows.map((row) => row.id));

  return sortNetworkContacts(
    rows
      .filter((row) => !excluded.has(row.user.id))
      .map((row) => {
        const remarkName = row.preference?.remarkName?.trim() ?? "";
        const displayName = remarkName || row.profile.nickname;
        return {
          accountId: row.accountId,
          userId: row.user.id,
          handle: row.user.handle,
          nickname: row.profile.nickname,
          displayName,
          remarkName,
          initials: row.profile.initials,
          bio: row.profile.bio,
          avatarUrl: row.avatarUrl,
          identityStatus: publicIdentityAccessStatus(
            identities.get(row.user.id),
          ),
          identityMark: identities.get(row.user.id) ?? null,
          relationship: mutual.has(row.user.id) ? "mutual" : "following",
          pinned: row.preference?.pinned ?? false,
          sortName: displayName,
          conversationId: null,
        } satisfies NetworkContactViewModel;
      }),
  );
}

export async function updateNetworkContactPreference(input: {
  viewerId: string;
  contactUserId: string;
  pinned?: boolean;
  remarkName?: string | null;
}): Promise<NetworkContactPreference> {
  const db = getDatabase();
  const [relationship] = await db
    .select({ id: follows.followedId })
    .from(follows)
    .where(
      and(
        eq(follows.followerId, input.viewerId),
        eq(follows.followedId, input.contactUserId),
      ),
    )
    .limit(1);
  if (!relationship) {
    throw new ApiError(404, "contact_not_found", "该同学不在你的联系人中。");
  }

  const [existing] = await db
    .select()
    .from(contactPreferences)
    .where(
      and(
        eq(contactPreferences.viewerId, input.viewerId),
        eq(contactPreferences.contactUserId, input.contactUserId),
      ),
    )
    .limit(1);
  const nextRemark =
    input.remarkName === undefined
      ? existing?.remarkName ?? null
      : input.remarkName?.trim() || null;
  const nextPinned = input.pinned ?? existing?.pinned ?? false;

  await db
    .insert(contactPreferences)
    .values({
      viewerId: input.viewerId,
      contactUserId: input.contactUserId,
      remarkName: nextRemark,
      pinned: nextPinned,
    })
    .onConflictDoUpdate({
      target: [
        contactPreferences.viewerId,
        contactPreferences.contactUserId,
      ],
      set: {
        remarkName: nextRemark,
        pinned: nextPinned,
        updatedAt: new Date(),
      },
    });

  return {
    userId: input.contactUserId,
    remarkName: nextRemark ?? "",
    pinned: nextPinned,
  };
}
