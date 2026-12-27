import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import {
  explainFeedRankingSignals,
  stableExplorationValue,
} from "@/lib/community/feed-ranking";

import {
  getDatabase,
  withDatabaseReadRetry,
  type Database,
  type DatabaseTransaction,
} from "@/lib/server/db/client";
import { getPublicBadgeSummary } from "@/lib/server/badge-engine";
import { batchActiveDesignations } from "@/lib/server/community-ops";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import { redactAnonymousPostIdentity } from "@/lib/server/data/post-privacy";
import { getPublicMembershipSummary } from "@/lib/server/membership";
import { getActiveRecommendationConfiguration } from "@/lib/server/recommendation-config";
import { postHasActiveCircleSourceCondition } from "@/lib/server/circle-lifecycle";
import {
  identityLabel,
  identityShortLabel,
  isEntityIdentityType,
  publicIdentityAccessStatus,
} from "@/lib/identity-recognition";
import {
  blocks,
  campusPlaces,
  circleMembers,
  circles,
  comments,
  communityAccounts,
  feedEvents,
  feedSessionItems,
  feedSessions,
  follows,
  identityClaims,
  mediaAssets,
  moderationActions,
  moderationCases,
  organizations,
  postLikes,
  postCoauthors,
  postMedia,
  posts,
  profiles,
  savedPosts,
  users,
  workflowRecords,
} from "@/lib/server/db/schema";

export type FeedCursor = { createdAt: string; id: string };
export type RecommendationCursor = { sessionId: string; position: number };

export function encodeCursor(cursor: FeedCursor) {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeCursor(value: string | null) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as FeedCursor;
    return parsed.createdAt && parsed.id ? parsed : null;
  } catch {
    return null;
  }
}

function encodeRecommendationCursor(cursor: RecommendationCursor) {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeRecommendationCursor(value: string | null) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as RecommendationCursor;
    return parsed.sessionId && Number.isInteger(parsed.position)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

const publicPostReviewCondition = and(
  eq(posts.moderationVisibility, "public"),
  or(
    eq(posts.auditStatus, "approved"),
    and(
      eq(posts.auditStatus, "pending"),
      eq(posts.moderationRiskLevel, "LOW"),
    ),
  ),
);

const publicCommentReviewCondition = and(
  eq(comments.moderationVisibility, "public"),
  or(
    eq(comments.auditStatus, "approved"),
    and(
      eq(comments.auditStatus, "pending"),
      eq(comments.moderationRiskLevel, "LOW"),
    ),
  ),
);

export async function hydratePosts(
  postRows: Array<{
    post: typeof posts.$inferSelect;
    profile: typeof profiles.$inferSelect;
    user: typeof users.$inferSelect;
    circle: typeof circles.$inferSelect | null;
  }>,
  viewerId?: string,
) {
  const db = getDatabase();
  if (!postRows.length) return [];
  const ids = postRows.map(({ post }) => post.id);
  const authorIds = [...new Set(postRows.map((row) => row.post.authorId))];
  const organizationIds = [
    ...new Set(
      postRows
        .map((row) => row.post.organizationId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const circleIds = [
    ...new Set(
      postRows
        .map((row) => row.circle?.id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const campusPlaceIds = [
    ...new Set(
      postRows
        .map((row) => row.post.campusPlaceId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const buddyPostIds = postRows
    .filter((row) => row.post.type === "buddy")
    .map((row) => row.post.id);
  const organizationRows = organizationIds.length
    ? await db
        .select()
        .from(organizations)
        .where(inArray(organizations.id, organizationIds))
    : [];
  const organizationById = new Map(
    organizationRows.map((organization) => [organization.id, organization]),
  );
  const organizationIdentityRows = organizationIds.length
    ? await db
        .select({
          organizationId: identityClaims.organizationId,
          type: identityClaims.type,
        })
        .from(identityClaims)
        .where(
          and(
            inArray(identityClaims.organizationId, organizationIds),
            eq(identityClaims.status, "active"),
          ),
        )
        .orderBy(desc(identityClaims.createdAt))
    : [];
  const organizationIdentityById = new Map<
    string,
    (typeof organizationIdentityRows)[number]["type"]
  >();
  for (const row of organizationIdentityRows) {
    if (
      row.organizationId &&
      isEntityIdentityType(row.type) &&
      !organizationIdentityById.has(row.organizationId)
    ) {
      organizationIdentityById.set(row.organizationId, row.type);
    }
  }
  const avatarIds = [
    ...new Set(
      [
        ...postRows.map((row) => row.profile.avatarMediaId),
        ...organizationRows.map((organization) => organization.avatarMediaId),
        ...postRows.map((row) => row.circle?.avatarMediaId),
      ]
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [
    mediaRows,
    avatarRows,
    interactionRows,
    commentRows,
  ] =
    await withDatabaseReadRetry(async () => Promise.all([
      db
        .select({
          postId: postMedia.postId,
          position: postMedia.position,
          media: mediaAssets,
        })
        .from(postMedia)
        .innerJoin(mediaAssets, eq(mediaAssets.id, postMedia.mediaId))
        .where(
          and(inArray(postMedia.postId, ids), eq(mediaAssets.status, "ready")),
        )
        .orderBy(postMedia.position),
      avatarIds.length
        ? db
            .select()
            .from(mediaAssets)
            .where(
              and(
                inArray(mediaAssets.id, avatarIds),
                eq(mediaAssets.status, "ready"),
              ),
            )
        : [],
      db
        .select({
          postId: posts.id,
          likeCount: sql<number>`(
            select count(*)::int
            from ${postLikes}
            where ${postLikes.postId} = ${posts.id}
          )`,
          saveCount: sql<number>`(
            select count(*)::int
            from ${savedPosts}
            where ${savedPosts.postId} = ${posts.id}
          )`,
          liked: viewerId
            ? sql<boolean>`exists (
                select 1 from ${postLikes}
                where ${postLikes.postId} = ${posts.id}
                  and ${postLikes.userId} = ${viewerId}
              )`
            : sql<boolean>`false`,
          saved: viewerId
            ? sql<boolean>`exists (
                select 1 from ${savedPosts}
                where ${savedPosts.postId} = ${posts.id}
                  and ${savedPosts.userId} = ${viewerId}
              )`
            : sql<boolean>`false`,
          following: viewerId
            ? sql<boolean>`exists (
                select 1 from ${follows}
                where ${follows.followerId} = ${viewerId}
                  and ${follows.followedId} = ${posts.authorId}
              )`
            : sql<boolean>`false`,
        })
        .from(posts)
        .where(inArray(posts.id, ids)),
      db
        .select({ postId: comments.postId, total: count() })
        .from(comments)
        .where(
          and(
            inArray(comments.postId, ids),
            isNull(comments.deletedAt),
            or(
              isNull(comments.parentId),
              inArray(
                comments.parentId,
                db.select({ id: comments.id }).from(comments).where(isNull(comments.deletedAt)),
              ),
            ),
            publicCommentReviewCondition,
          ),
        )
        .groupBy(comments.postId),
    ]));
  const [badgeMap, identityMap, membershipMap, designationMap] = await Promise.all([
      getPublicBadgeSummary(authorIds),
      getPublicIdentitySummary(authorIds),
      getPublicMembershipSummary(authorIds),
      batchActiveDesignations(authorIds),
  ]);
  const [circleRoleRows, coauthorRows, campusPlaceRows, buddyCountRows] =
    await withDatabaseReadRetry(async () => Promise.all([
      circleIds.length
        ? db
            .select({
              circleId: circleMembers.circleId,
              userId: circleMembers.userId,
              role: circleMembers.role,
            })
            .from(circleMembers)
            .where(
              and(
                inArray(circleMembers.circleId, circleIds),
                inArray(circleMembers.userId, authorIds),
                inArray(circleMembers.role, ["owner", "admin"]),
              ),
            )
        : [],
      db
        .select({
          postId: postCoauthors.postId,
          accountId: postCoauthors.accountId,
          kind: communityAccounts.kind,
          userId: communityAccounts.userId,
          nickname: profiles.nickname,
          userHandle: users.handle,
          organizationName: organizations.name,
          organizationSlug: organizations.slug,
        })
        .from(postCoauthors)
        .innerJoin(
          communityAccounts,
          eq(communityAccounts.id, postCoauthors.accountId),
        )
        .leftJoin(users, eq(users.id, communityAccounts.userId))
        .leftJoin(profiles, eq(profiles.userId, communityAccounts.userId))
        .leftJoin(
          organizations,
          eq(organizations.id, communityAccounts.organizationId),
        )
        .where(
          and(
            inArray(postCoauthors.postId, ids),
            eq(postCoauthors.status, "accepted"),
          ),
        ),
      campusPlaceIds.length
        ? db
            .select()
            .from(campusPlaces)
            .where(inArray(campusPlaces.id, campusPlaceIds))
        : [],
      buddyPostIds.length
        ? db
            .select({ entityId: workflowRecords.entityId, total: count() })
            .from(workflowRecords)
            .where(
              and(
                eq(workflowRecords.entityType, "buddy"),
                inArray(workflowRecords.entityId, buddyPostIds),
                eq(workflowRecords.stage, "joined"),
                eq(workflowRecords.status, "active"),
              ),
            )
            .groupBy(workflowRecords.entityId)
        : [],
    ]));
  const avatarById = new Map(avatarRows.map((asset) => [asset.id, asset]));
  const circleRoleBySubject = new Map(
    circleRoleRows.map((row) => [`${row.circleId}:${row.userId}`, row.role]),
  );
  const interactionsByPost = new Map(
    interactionRows.map((row) => [row.postId, row]),
  );
  const commentsByPost = new Map(
    commentRows.map((row) => [row.postId, Number(row.total)]),
  );
  const campusPlaceById = new Map(
    campusPlaceRows.map((place) => [place.id, place]),
  );
  const buddyCountByPost = new Map(
    buddyCountRows.map((row) => [row.entityId, Number(row.total)]),
  );
  const mediaByPost = new Map<string, Array<typeof mediaAssets.$inferSelect>>();
  for (const row of mediaRows) {
    const current = mediaByPost.get(row.postId) ?? [];
    current.push(row.media);
    mediaByPost.set(row.postId, current);
  }
  const coauthorsByPost = new Map<
    string,
    Array<{ accountId: string; name: string; profileHref: string }>
  >();
  for (const row of coauthorRows) {
    const name = row.kind === "entity" ? row.organizationName : row.nickname;
    const handle = row.kind === "entity" ? row.organizationSlug : row.userHandle;
    if (!name || !handle || (row.kind === "person" && !row.userId)) continue;
    const current = coauthorsByPost.get(row.postId) ?? [];
    current.push({
      accountId: row.accountId,
      name,
      profileHref:
        row.kind === "entity"
          ? `/organizations/${handle}`
          : `/profile/${row.userId}`,
    });
    coauthorsByPost.set(row.postId, current);
  }
  return postRows.map(({ post, profile, user, circle }) => {
    const organization = post.organizationId
      ? organizationById.get(post.organizationId) ?? null
      : null;
    const organizationIdentityType = organization
      ? organizationIdentityById.get(organization.id) ?? null
      : null;
    const organizationIdentity = organization && organizationIdentityType
      ? {
          type: organizationIdentityType,
          label: identityLabel(organizationIdentityType),
          shortLabel: identityShortLabel(organizationIdentityType),
          status: "verified" as const,
          subjectId: organization.id,
          subjectType: "organization" as const,
        }
      : null;
    const circleRole = circle
      ? circleRoleBySubject.get(`${circle.id}:${user.id}`)
      : null;
    const hydrated = {
      ...post,
      featureData:
        post.type === "buddy"
          ? {
              ...post.featureData,
              currentPeople: 1 + (buddyCountByPost.get(post.id) ?? 0),
            }
          : post.featureData,
      campusPlace: post.campusPlaceId
        ? (() => {
            const place = campusPlaceById.get(post.campusPlaceId);
            return place
              ? {
                  id: place.id,
                  canonicalName: place.canonicalName,
                  campus: place.campus,
                  category: place.category,
                  enabled: place.enabled,
                }
              : null;
          })()
        : null,
      author: {
      id: organization?.id ?? user.id,
      handle: organization?.slug ?? user.handle,
      nickname: post.anonymous
        ? "匿名同学"
        : organization?.name ?? profile.nickname,
      initials: post.anonymous
        ? "匿"
        : organization?.initials ?? profile.initials,
      avatarMediaId: post.anonymous
        ? null
        : organization?.avatarMediaId ?? profile.avatarMediaId,
      avatarUrl: post.anonymous
        ? null
        : (avatarById.get(
            organization?.avatarMediaId ?? profile.avatarMediaId ?? "",
          )?.publicUrl ?? null),
      gender: post.anonymous || organization ? "unspecified" : profile.gender,
      campusVerified: post.anonymous
        ? false
        : Boolean(organizationIdentity ?? identityMap.get(user.id)),
      campusAccessStatus: post.anonymous
        ? "unverified"
        : publicIdentityAccessStatus(
            organizationIdentity ?? identityMap.get(user.id),
          ),
      identityMark: post.anonymous
        ? null
        : organizationIdentity ?? identityMap.get(user.id) ?? null,
      subjectType: organization ? ("organization" as const) : ("user" as const),
      profileHref: organization
        ? `/organizations/${organization.slug}`
        : `/profile/${user.id}`,
      primaryBadge:
        post.anonymous || organization ? null : (badgeMap.get(user.id) ?? null),
      membershipTier:
        post.anonymous || organization ? null : (membershipMap.get(user.id) ?? null),
      designations:
        post.anonymous || organization ? [] : (designationMap.get(user.id) ?? []),
      communityRole:
        post.anonymous || organization || !circleRole || !circle
          ? null
          : {
              role: circleRole,
              label: circleRole === "owner" ? ("圈主" as const) : ("圈管理员" as const),
              scope: circle.name,
            },
      following: post.anonymous
        ? false
        : organization
          ? false
           : Boolean(interactionsByPost.get(post.id)?.following),
    },
    coauthors: post.anonymous ? [] : (coauthorsByPost.get(post.id) ?? []),
    circle: circle
      ? {
          id: circle.id,
          slug: circle.slug,
          name: circle.name,
          lifecycleStatus: circle.lifecycleStatus,
          avatarMediaId: circle.avatarMediaId,
          avatarUrl:
            avatarById.get(circle.avatarMediaId ?? "")?.publicUrl ?? null,
        }
      : null,
    media: (mediaByPost.get(post.id) ?? []).map(asset => post.anonymous ? {
      id: asset.id,
      publicUrl: asset.publicUrl ? `/api/media/public/asset/${asset.id}` : null,
      width: asset.width,
      height: asset.height,
    } : asset),
    stats: {
      likes: Number(interactionsByPost.get(post.id)?.likeCount ?? 0),
      saves: Number(interactionsByPost.get(post.id)?.saveCount ?? 0),
      comments: commentsByPost.get(post.id) ?? 0,
    },
    viewer: {
      liked: Boolean(interactionsByPost.get(post.id)?.liked),
      saved: Boolean(interactionsByPost.get(post.id)?.saved),
      owner: viewerId === post.authorId,
      },
    };
    if (organization) {
      Object.defineProperty(hydrated, "authorId", {
        value: post.authorId,
        enumerable: false,
      });
    }
    return redactAnonymousPostIdentity(hydrated);
  });
}

const terminalRecommendationStatuses = new Set([
  "sold",
  "completed",
  "closed",
  "cancelled",
  "returned",
  "已售出",
  "已完成",
  "已关闭",
  "已归还",
]);
const halfLifeHours: Record<string, number> = {
  errand: 12,
  lost: 12,
  daily: 18,
  treehole: 18,
  circle: 36,
  buddy: 36,
  market: 72,
  skills: 72,
};

async function recommendationPage(input: {
  cursor?: string | null;
  type?: typeof posts.$inferSelect.type;
  limit: number;
  viewerId: string;
}) {
  const db = getDatabase();
  const existingCursor = decodeRecommendationCursor(input.cursor ?? null);
  if (existingCursor) {
    const [session] = await withDatabaseReadRetry(() =>
      db
        .select()
        .from(feedSessions)
        .where(
          and(
            eq(feedSessions.id, existingCursor.sessionId),
            eq(feedSessions.userId, input.viewerId),
            gt(feedSessions.expiresAt, new Date()),
          ),
        )
        .limit(1),
    );
    if (session && (session.filterType ?? null) === (input.type ?? null)) {
      const positions = await withDatabaseReadRetry(() =>
        db
          .select()
          .from(feedSessionItems)
          .where(
            and(
              eq(feedSessionItems.sessionId, session.id),
              gte(feedSessionItems.position, existingCursor.position),
            ),
          )
          .orderBy(asc(feedSessionItems.position))
          .limit(input.limit + 1),
      );
      const page = positions.slice(0, input.limit);
      if (!page.length)
        return { items: [], nextCursor: null, sessionId: session.id };
      const ids = page.map((item) => item.postId);
      const rows = await withDatabaseReadRetry(() =>
        db
          .select({
            post: posts,
            profile: profiles,
            user: users,
            circle: circles,
          })
          .from(posts)
          .innerJoin(users, eq(users.id, posts.authorId))
          .innerJoin(profiles, eq(profiles.userId, users.id))
          .leftJoin(circles, eq(circles.id, posts.circleId))
          .where(
            and(
              inArray(posts.id, ids),
              postHasActiveCircleSourceCondition,
            ),
          ),
      );
      const hydrated = await hydratePosts(rows, input.viewerId);
      const byId = new Map(hydrated.map((item) => [item.id, item]));
      return {
        items: page.map((item) => byId.get(item.postId)).filter(Boolean),
        nextCursor:
          positions.length > input.limit
            ? encodeRecommendationCursor({
                sessionId: session.id,
                position: page.at(-1)!.position + 1,
              })
            : null,
        sessionId: session.id,
      };
    }
  }

  const snapshot = new Date();
  const recommendationConfiguration =
    await getActiveRecommendationConfiguration();
  const candidateLimit = Math.min(
    recommendationConfiguration.parameters.candidateLimit,
    Math.max(100, input.limit * 5),
  );
  const viewerBlockedAuthor = db
    .select({ value: sql`1` })
    .from(blocks)
    .where(
      and(
        eq(blocks.blockerId, input.viewerId),
        eq(blocks.blockedId, posts.authorId),
      ),
    );
  const authorBlockedViewer = db
    .select({ value: sql`1` })
    .from(blocks)
    .where(
      and(
        eq(blocks.blockerId, posts.authorId),
        eq(blocks.blockedId, input.viewerId),
      ),
    );
  const activeAuthorSuspension = db
    .select({ value: sql`1` })
    .from(moderationActions)
    .where(
      and(
        eq(moderationActions.subjectUserId, posts.authorId),
        eq(moderationActions.actionType, "account_suspend"),
        eq(moderationActions.status, "active"),
        lte(moderationActions.startsAt, snapshot),
        or(
          isNull(moderationActions.expiresAt),
          gt(moderationActions.expiresAt, snapshot),
        ),
      ),
    );
  const viewerFollowsAuthor = db
    .select({ value: sql`1` })
    .from(follows)
    .where(
      and(
        eq(follows.followerId, input.viewerId),
        eq(follows.followedId, posts.authorId),
      ),
    );
  const candidateRows = await withDatabaseReadRetry(() =>
    db
      .select({ post: posts, profile: profiles, user: users, circle: circles })
      .from(posts)
      .innerJoin(users, eq(users.id, posts.authorId))
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(circles, eq(circles.id, posts.circleId))
      .where(
        and(
          eq(posts.auditStatus, "approved"),
          eq(posts.moderationVisibility, "public"),
          eq(posts.recommendationEligible, true),
          eq(posts.publicationState, "published"),
          eq(posts.visibility, "public"),
          eq(users.lifecycleStatus, "active"),
          postHasActiveCircleSourceCondition,
          isNull(posts.deletedAt),
          input.type ? eq(posts.type, input.type) : undefined,
          notExists(viewerBlockedAuthor),
          notExists(authorBlockedViewer),
          notExists(activeAuthorSuspension),
          gte(posts.createdAt, new Date(snapshot.getTime() - 30 * 86_400_000)),
        ),
      )
      .orderBy(
        desc(
          sql`${posts.createdAt} + case when ${exists(viewerFollowsAuthor)} then interval '7 days' else interval '0 days' end`,
        ),
        desc(posts.id),
      )
      .limit(candidateLimit),
  );
  const rankableRows = candidateRows.filter(
    ({ post }) => !terminalRecommendationStatuses.has(post.status),
  );
  const candidateIds = rankableRows.map(({ post }) => post.id);
  const since72h = new Date(snapshot.getTime() - 72 * 3_600_000);
  const since30d = new Date(snapshot.getTime() - 30 * 86_400_000);
  const [
    joinedRows,
    recentEvents,
    typeLikes,
    typeSaves,
    typeComments,
    negativeTypes,
    globalImpressions,
    moderationCaseCounts,
    rankingInteractionRows,
    rankingCommentRows,
  ] = await withDatabaseReadRetry(() => Promise.all([
    db
      .select({ circleId: circleMembers.circleId })
      .from(circleMembers)
      .where(eq(circleMembers.userId, input.viewerId)),
    db
      .select()
      .from(feedEvents)
      .where(
        and(
          eq(feedEvents.userId, input.viewerId),
          or(
            gte(feedEvents.createdAt, since72h),
            inArray(feedEvents.eventType, ["hide", "not_interested"]),
          ),
        ),
      ),
    db
      .select({ type: posts.type, total: count() })
      .from(postLikes)
      .innerJoin(posts, eq(posts.id, postLikes.postId))
      .where(
        and(
          eq(postLikes.userId, input.viewerId),
          gte(postLikes.createdAt, since30d),
        ),
      )
      .groupBy(posts.type),
    db
      .select({ type: posts.type, total: count() })
      .from(savedPosts)
      .innerJoin(posts, eq(posts.id, savedPosts.postId))
      .where(
        and(
          eq(savedPosts.userId, input.viewerId),
          gte(savedPosts.createdAt, since30d),
        ),
      )
      .groupBy(posts.type),
    db
      .select({ type: posts.type, total: count() })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .where(
        and(
          eq(comments.authorId, input.viewerId),
          gte(comments.createdAt, since30d),
          isNull(comments.deletedAt),
        ),
      )
      .groupBy(posts.type),
    db
      .select({ type: posts.type, total: count() })
      .from(feedEvents)
      .innerJoin(posts, eq(posts.id, feedEvents.postId))
      .where(
        and(
          eq(feedEvents.userId, input.viewerId),
          eq(feedEvents.eventType, "not_interested"),
          gte(feedEvents.createdAt, since30d),
        ),
      )
      .groupBy(posts.type),
    candidateIds.length
      ? db
          .select({ postId: feedEvents.postId, total: count() })
          .from(feedEvents)
          .where(
            and(
              inArray(feedEvents.postId, candidateIds),
              eq(feedEvents.eventType, "impression"),
              gte(feedEvents.createdAt, since30d),
            ),
          )
          .groupBy(feedEvents.postId)
      : [],
    candidateIds.length
      ? db
          .select({ targetId: moderationCases.targetId, total: count() })
          .from(moderationCases)
          .where(
            and(
              eq(moderationCases.targetType, "post"),
              inArray(moderationCases.targetId, candidateIds),
              gte(moderationCases.createdAt, since30d),
            ),
          )
          .groupBy(moderationCases.targetId)
      : [],
    candidateIds.length
      ? db
          .select({
            postId: posts.id,
            likeCount: sql<number>`(
              select count(*)::int
              from ${postLikes}
              where ${postLikes.postId} = ${posts.id}
            )`,
            saveCount: sql<number>`(
              select count(*)::int
              from ${savedPosts}
              where ${savedPosts.postId} = ${posts.id}
            )`,
            liked: sql<boolean>`exists (
              select 1 from ${postLikes}
              where ${postLikes.postId} = ${posts.id}
                and ${postLikes.userId} = ${input.viewerId}
            )`,
            saved: sql<boolean>`exists (
              select 1 from ${savedPosts}
              where ${savedPosts.postId} = ${posts.id}
                and ${savedPosts.userId} = ${input.viewerId}
            )`,
            following: sql<boolean>`exists (
              select 1 from ${follows}
              where ${follows.followerId} = ${input.viewerId}
                and ${follows.followedId} = ${posts.authorId}
            )`,
          })
          .from(posts)
          .where(inArray(posts.id, candidateIds))
      : [],
    candidateIds.length
      ? db
          .select({ postId: comments.postId, total: count() })
          .from(comments)
          .where(
            and(
              inArray(comments.postId, candidateIds),
              isNull(comments.deletedAt),
              publicCommentReviewCondition,
            ),
          )
          .groupBy(comments.postId)
      : [],
  ]));
  const joined = new Set(joinedRows.map((row) => row.circleId));
  const preferences = new Map<string, number>();
  for (const row of [...typeLikes, ...typeSaves, ...typeComments])
    preferences.set(
      row.type,
      (preferences.get(row.type) ?? 0) + Number(row.total),
    );
  const preferenceMax = Math.max(1, ...preferences.values());
  const globalImpressionByPost = new Map(
    globalImpressions.map((row) => [row.postId, Number(row.total)]),
  );
  const moderationCasesByPost = new Map(
    moderationCaseCounts.map((row) => [row.targetId, Number(row.total)]),
  );
  const rankingInteractionsByPost = new Map(
    rankingInteractionRows.map((row) => [row.postId, row]),
  );
  const rankingCommentsByPost = new Map(
    rankingCommentRows.map((row) => [row.postId, Number(row.total)]),
  );
  const scored = rankableRows
    .flatMap((row) => {
      const item = row.post;
      const interaction = rankingInteractionsByPost.get(item.id);
      const liked = Boolean(interaction?.liked);
      const saved = Boolean(interaction?.saved);
      const itemEvents = recentEvents.filter(
        (event) => event.postId === item.id,
      );
      if (
        itemEvents.some(
          (event) =>
            event.eventType === "hide" || event.eventType === "not_interested",
        )
      )
        return [];
      const impressions = itemEvents.filter(
        (event) =>
          event.eventType === "impression" && event.createdAt >= since72h,
      );
      if (impressions.length >= 2 && !liked && !saved)
        return [];
      const ageHours = Math.max(
        0,
        (snapshot.getTime() - new Date(item.createdAt).getTime()) / 3_600_000,
      );
      const freshness = Math.pow(0.5, ageHours / (halfLifeHours[item.type] ?? 36));
      const socialAffinity = interaction?.following ? 1 : 0;
      const circleAffinity = row.circle && joined.has(row.circle.id) ? 1 : 0;
      const interest = (preferences.get(item.type) ?? 0) / preferenceMax;
      const quality = Math.min(
        1,
        Math.log1p(
          Number(interaction?.likeCount ?? 0) +
            (rankingCommentsByPost.get(item.id) ?? 0) * 2 +
            Number(interaction?.saveCount ?? 0),
        ) / Math.log(80),
      );
      const seenPenalty =
        impressions.some(
          (event) =>
            event.createdAt >= new Date(snapshot.getTime() - 24 * 3_600_000),
        ) &&
        !liked &&
        !saved
          ? 0.8
          : 0;
      const negativePreference = Math.min(
        1,
        Number(
          negativeTypes.find((row) => row.type === item.type)?.total ?? 0,
        ) * 0.2,
      );
      const utility = ["market", "errand", "skills", "buddy", "lost"].includes(item.type) ? 1 : row.circle ? 0.7 : 0.5;
      const globalImpressionCount = globalImpressionByPost.get(item.id) ?? 0;
      const moderationCaseCount = moderationCasesByPost.get(item.id) ?? 0;
      const riskPenalty = Math.min(
        1,
        (item.moderationRiskLevel === "HIGH"
          ? 0.85
          : item.moderationRiskLevel === "MEDIUM"
            ? 0.45
            : 0) +
          moderationCaseCount * 0.15,
      );
      const accountCreatedAt = row.user.createdAt;
      const accountAgeDays = accountCreatedAt
        ? Math.max(
            0,
            (snapshot.getTime() - accountCreatedAt.getTime()) / 86_400_000,
          )
        : Number.POSITIVE_INFINITY;
      const explorationSignal = impressions.length
        ? 0
        : 0.5 + stableExplorationValue(`${input.viewerId}:${item.id}`) * 0.5;
      const eligibleExplorationStrategy =
        accountAgeDays <= recommendationConfiguration.parameters.newCreatorDays &&
        globalImpressionCount <
          recommendationConfiguration.parameters.underexposedImpressionThreshold
          ? ("exploration_new_creator" as const)
          : ageHours <= recommendationConfiguration.parameters.freshContentHours
            ? ("exploration_fresh" as const)
            : globalImpressionCount <
                  recommendationConfiguration.parameters
                    .underexposedImpressionThreshold && quality >= 0.2
              ? ("exploration_underexposed" as const)
              : null;
      const signals = {
        freshness,
        socialAffinity,
        circleAffinity,
        interestAffinity: interest,
        campusUtility: utility,
        quality,
        exploration: explorationSignal,
        negativeFeedback: Math.min(1, seenPenalty + negativePreference),
        riskPenalty,
        repetitionPenalty: Math.min(1, impressions.length * 0.35),
      };
      const explanation = explainFeedRankingSignals(
        signals,
        recommendationConfiguration.weights,
      );
      return [
        {
          row,
          score: explanation.total,
          eligibleExplorationStrategy,
          explanation: {
            algorithmVersion: recommendationConfiguration.algorithmVersion,
            configurationVersion: recommendationConfiguration.version,
            ...signals,
            ...explanation.contributions,
            score: explanation.total,
            globalImpressions: globalImpressionCount,
            moderationCases: moderationCaseCount,
          },
        },
      ];
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        new Date(b.row.post.createdAt).getTime() -
          new Date(a.row.post.createdAt).getTime() ||
        b.row.post.id.localeCompare(a.row.post.id),
    );
  const maximumSessionItems = Math.min(200, scored.length);
  const maximumExplorationItems = Math.ceil(
    maximumSessionItems *
      recommendationConfiguration.parameters.explorationQuota,
  );
  const explorationIds = new Set(
    scored
      .filter((entry) => entry.eligibleExplorationStrategy)
      .sort(
        (left, right) =>
          stableExplorationValue(`${input.viewerId}:${right.row.post.id}`) -
            stableExplorationValue(`${input.viewerId}:${left.row.post.id}`) ||
          right.score - left.score,
      )
      .slice(0, maximumExplorationItems)
      .map((entry) => entry.row.post.id),
  );
  const explorationPool = scored.filter((entry) =>
    explorationIds.has(entry.row.post.id),
  );
  const exploitationPool = scored.filter(
    (entry) => !explorationIds.has(entry.row.post.id),
  );
  const selected: Array<
    (typeof scored)[number] & {
      strategy:
        | "exploitation"
        | "exploration_new_creator"
        | "exploration_fresh"
        | "exploration_underexposed";
    }
  > = [];
  const authorCounts = new Map<string, number>();
  const typeCounts = new Map<string, number>();
  let explorationCount = 0;
  const explorationInterval = Math.max(
    4,
    Math.round(1 / recommendationConfiguration.parameters.explorationQuota),
  );
  function takeNext(
    pool: typeof scored,
    strategy: "exploitation" | (typeof scored)[number]["eligibleExplorationStrategy"],
  ) {
    const index = pool.findIndex((candidate) => {
      const authorCount = authorCounts.get(candidate.row.post.authorId) ?? 0;
      const typeCount = typeCounts.get(candidate.row.post.type) ?? 0;
      const typeLimit = Math.max(
        1,
        Math.ceil(
          (selected.length + 1) *
            recommendationConfiguration.parameters.maxTypeShare,
        ),
      );
      const previous = selected.at(-1)?.row;
      return (
        input.type ||
        (authorCount <
          recommendationConfiguration.parameters.maxAuthorPerSession &&
          typeCount < typeLimit &&
          previous?.post.authorId !== candidate.row.post.authorId &&
          (!previous?.circle?.id ||
            previous.circle.id !== candidate.row.circle?.id ||
            previous.post.type !== candidate.row.post.type))
      );
    });
    if (index < 0) return false;
    const [candidate] = pool.splice(index, 1);
    if (!candidate) return false;
    const resolvedStrategy =
      strategy === "exploitation"
        ? "exploitation"
        : candidate.eligibleExplorationStrategy ?? "exploration_fresh";
    selected.push({ ...candidate, strategy: resolvedStrategy });
    authorCounts.set(
      candidate.row.post.authorId,
      (authorCounts.get(candidate.row.post.authorId) ?? 0) + 1,
    );
    typeCounts.set(
      candidate.row.post.type,
      (typeCounts.get(candidate.row.post.type) ?? 0) + 1,
    );
    if (resolvedStrategy !== "exploitation") explorationCount += 1;
    return true;
  }
  while (selected.length < maximumSessionItems) {
    const shouldExplore =
      explorationCount < maximumExplorationItems &&
      explorationPool.length > 0 &&
      (selected.length + 1) % explorationInterval === 0;
    const added = shouldExplore
      ? takeNext(explorationPool, explorationPool[0]?.eligibleExplorationStrategy ?? null)
      : takeNext(exploitationPool, "exploitation");
    if (!added) {
      if (
        explorationCount < maximumExplorationItems &&
        takeNext(explorationPool, explorationPool[0]?.eligibleExplorationStrategy ?? null)
      )
        continue;
      if (takeNext(exploitationPool, "exploitation")) continue;
      break;
    }
  }
  await db
    .delete(feedSessions)
    .where(
      and(
        eq(feedSessions.userId, input.viewerId),
        lt(feedSessions.expiresAt, snapshot),
      ),
    );
  const [session] = await db
    .insert(feedSessions)
    .values({
      userId: input.viewerId,
      filterType: input.type ?? null,
      expiresAt: new Date(
        snapshot.getTime() +
          recommendationConfiguration.parameters.sessionMinutes * 60_000,
      ),
    })
    .returning();
  if (session && selected.length)
    await db
      .insert(feedSessionItems)
      .values(
        selected.map((entry, position) => ({
          sessionId: session.id,
          postId: entry.row.post.id,
          position,
          score: Math.round(entry.score * 1000),
          scoreExplanation: entry.explanation,
          strategy: entry.strategy,
          configurationVersion: recommendationConfiguration.version,
        })),
      );
  const pageEntries = selected.slice(0, input.limit);
  const hydratedPage = await hydratePosts(
    pageEntries.map((entry) => entry.row),
    input.viewerId,
  );
  const hydratedPageById = new Map(
    hydratedPage.map((item) => [item.id, item]),
  );
  const page = pageEntries
    .map((entry) => hydratedPageById.get(entry.row.post.id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  return {
    items: page,
    nextCursor:
      session && selected.length > input.limit
        ? encodeRecommendationCursor({
            sessionId: session.id,
            position: input.limit,
          })
        : null,
    sessionId: session?.id ?? null,
  };
}

export async function listFeed(input: {
  cursor?: string | null;
  type?: typeof posts.$inferSelect.type;
  limit?: number;
  viewerId?: string;
  mode?: "recommended" | "latest" | "following";
}) {
  const db = getDatabase();
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 40);
  if (input.mode === "recommended" && input.viewerId)
    return recommendationPage({
      cursor: input.cursor,
      type: input.type,
      limit,
      viewerId: input.viewerId,
    });
  const cursor = decodeCursor(input.cursor ?? null);
  const viewerBlockedAuthor = input.viewerId
    ? db
        .select({ value: sql`1` })
        .from(blocks)
        .where(
          and(
            eq(blocks.blockerId, input.viewerId),
            eq(blocks.blockedId, posts.authorId),
          ),
        )
    : null;
  const authorBlockedViewer = input.viewerId
    ? db
        .select({ value: sql`1` })
        .from(blocks)
        .where(
          and(
            eq(blocks.blockerId, posts.authorId),
            eq(blocks.blockedId, input.viewerId),
          ),
        )
    : null;
  const viewerFollowsAuthor = input.viewerId
    ? db
        .select({ value: sql`1` })
        .from(follows)
        .where(
          and(
            eq(follows.followerId, input.viewerId),
            eq(follows.followedId, posts.authorId),
          ),
        )
    : null;
  const where = and(
    publicPostReviewCondition,
    eq(posts.publicationState, "published"),
    eq(posts.visibility, "public"),
    isNull(posts.deletedAt),
    postHasActiveCircleSourceCondition,
    input.type ? eq(posts.type, input.type) : undefined,
    viewerBlockedAuthor ? notExists(viewerBlockedAuthor) : undefined,
    authorBlockedViewer ? notExists(authorBlockedViewer) : undefined,
    input.mode === "following"
      ? viewerFollowsAuthor
        ? exists(viewerFollowsAuthor)
        : sql`false`
      : undefined,
    cursor
      ? or(
          lt(posts.createdAt, new Date(cursor.createdAt)),
          and(
            eq(posts.createdAt, new Date(cursor.createdAt)),
            lt(posts.id, cursor.id),
          ),
        )
      : undefined,
  );
  const rows = await withDatabaseReadRetry(() =>
    db
      .select({ post: posts, profile: profiles, user: users, circle: circles })
      .from(posts)
      .innerJoin(users, eq(users.id, posts.authorId))
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(circles, eq(circles.id, posts.circleId))
      .where(where)
      .orderBy(desc(posts.createdAt), desc(posts.id))
      .limit(limit + 1),
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const items = await hydratePosts(page, input.viewerId);
  const last = page.at(-1)?.post;
  return {
    items,
    nextCursor:
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id })
        : null,
    sessionId: null,
  };
}

/** Apply the same visibility policy to reads and transaction-locked writes. */
export async function canViewPost(
  db: Database | DatabaseTransaction,
  post: Pick<typeof posts.$inferSelect, "authorId" | "deletedAt" | "moderationVisibility" | "auditStatus" | "moderationRiskLevel" | "publicationState" | "visibility">,
  viewerId?: string,
) {
  if (post.deletedAt) return false;
  if (post.authorId !== viewerId) {
    if (viewerId) {
      const [blocked] = await db
        .select({ blockerId: blocks.blockerId })
        .from(blocks)
        .where(
          or(
            and(
              eq(blocks.blockerId, viewerId),
              eq(blocks.blockedId, post.authorId),
            ),
            and(
              eq(blocks.blockerId, post.authorId),
              eq(blocks.blockedId, viewerId),
            ),
          ),
        )
        .limit(1);
      if (blocked) return false;
    }
    if (
      post.moderationVisibility !== "public" ||
      (post.auditStatus !== "approved" &&
        !(
          post.auditStatus === "pending" &&
          post.moderationRiskLevel === "LOW"
        )) ||
      post.publicationState !== "published" ||
      post.visibility === "private"
    )
      return false;
    if (post.visibility === "followers") {
      if (!viewerId) return false;
      const [relationship] = await db
        .select({ followerId: follows.followerId })
        .from(follows)
        .where(
          and(
            eq(follows.followerId, viewerId),
            eq(follows.followedId, post.authorId),
          ),
        )
        .limit(1);
      if (!relationship) return false;
    }
  }
  return true;
}

export async function findPost(postId: string, viewerId?: string) {
  const db = getDatabase();
  const [row] = await db
    .select({ post: posts, profile: profiles, user: users, circle: circles })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.authorId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(circles, eq(circles.id, posts.circleId))
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt)))
    .limit(1);
  if (!row || !(await canViewPost(db, row.post, viewerId))) return null;
  return (await hydratePosts([row], viewerId))[0] ?? null;
}

export async function listAuthorPosts(authorId: string, viewerId?: string) {
  const db = getDatabase();
  const viewerFollowsAuthor =
    viewerId && viewerId !== authorId
      ? db
          .select({ value: sql`1` })
          .from(follows)
          .where(
            and(
              eq(follows.followerId, viewerId),
              eq(follows.followedId, authorId),
            ),
          )
      : null;
  const rows = await db
    .select({ post: posts, profile: profiles, user: users, circle: circles })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.authorId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(circles, eq(circles.id, posts.circleId))
    .where(
      and(
        eq(posts.authorId, authorId),
        isNull(posts.deletedAt),
        viewerId === authorId
          ? undefined
          : and(
              eq(posts.publicationState, "published"),
              eq(posts.anonymous, false),
              ne(posts.type, "treehole"),
              or(
                eq(posts.visibility, "public"),
                viewerFollowsAuthor
                  ? and(
                      eq(posts.visibility, "followers"),
                      exists(viewerFollowsAuthor),
                    )
                  : undefined,
              ),
              publicPostReviewCondition,
            ),
      ),
    )
    .orderBy(desc(posts.createdAt));
  return hydratePosts(rows, viewerId);
}

export async function listOrganizationPosts(
  organizationId: string,
  viewerId?: string,
  includeManaged = false,
) {
  const rows = await getDatabase()
    .select({ post: posts, profile: profiles, user: users, circle: circles })
    .from(posts)
    .innerJoin(users, eq(users.id, posts.authorId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(circles, eq(circles.id, posts.circleId))
    .where(
      and(
        eq(posts.organizationId, organizationId),
        isNull(posts.deletedAt),
        includeManaged
          ? undefined
          : and(
              eq(posts.publicationState, "published"),
              eq(posts.anonymous, false),
              ne(posts.type, "treehole"),
              eq(posts.visibility, "public"),
              publicPostReviewCondition,
            ),
      ),
    )
    .orderBy(desc(posts.createdAt));
  return hydratePosts(rows, viewerId);
}

export async function listViewerCollection(
  userId: string,
  kind: "saved" | "liked",
) {
  const db = getDatabase();
  const base = db.select({
    post: posts,
    profile: profiles,
    user: users,
    circle: circles,
  });
  const rows =
    kind === "saved"
      ? await base
          .from(savedPosts)
          .innerJoin(posts, eq(posts.id, savedPosts.postId))
          .innerJoin(users, eq(users.id, posts.authorId))
          .innerJoin(profiles, eq(profiles.userId, users.id))
          .leftJoin(circles, eq(circles.id, posts.circleId))
          .where(
            and(
              eq(savedPosts.userId, userId),
              isNull(posts.deletedAt),
              or(
                eq(posts.authorId, userId),
                and(
                  eq(posts.publicationState, "published"),
                  eq(posts.visibility, "public"),
                  publicPostReviewCondition,
                ),
              ),
            ),
          )
          .orderBy(desc(savedPosts.createdAt))
      : await base
          .from(postLikes)
          .innerJoin(posts, eq(posts.id, postLikes.postId))
          .innerJoin(users, eq(users.id, posts.authorId))
          .innerJoin(profiles, eq(profiles.userId, users.id))
          .leftJoin(circles, eq(circles.id, posts.circleId))
          .where(
            and(
              eq(postLikes.userId, userId),
              isNull(posts.deletedAt),
              or(
                eq(posts.authorId, userId),
                and(
                  eq(posts.publicationState, "published"),
                  eq(posts.visibility, "public"),
                  publicPostReviewCondition,
                ),
              ),
            ),
          )
          .orderBy(desc(postLikes.createdAt));
  return hydratePosts(rows, userId);
}
