import {
  and,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  lte,
  notExists,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import type {
  SearchQuery,
  SearchResultPage,
  SearchResultType,
  SearchResultViewModel,
} from "@/lib/community/types";
import { isCampusRealLifeDiscoverable } from "@/lib/campus-real-life";
import {
  findSearchActions,
  type SearchActionOverride,
} from "@/lib/search-actions";
import {
  DEFAULT_SEARCH_SYNONYMS,
  compactSearchTerm,
  normalizeSearchTerm,
  rankSearchCandidate,
  type SearchRank,
} from "@/lib/search-ranking";
import { DEFAULT_CAPABILITY_POLICIES } from "@/lib/server/capability-policy";
import { getDatabase } from "@/lib/server/db/client";
import {
  blocks,
  campusPlaces,
  capabilityPolicies,
  circles,
  comments,
  moderationActions,
  organizations,
  postLikes,
  posts,
  profiles,
  savedPosts,
  searchOperationRules,
  users,
} from "@/lib/server/db/schema";
import { activeCircleCondition } from "@/lib/server/circle-lifecycle";
import { recordAnonymousSearchAggregate } from "@/lib/server/search-analytics";
import { getPublicIdentitySummary } from "@/lib/server/identity";
import { publicIdentityAccessStatus } from "@/lib/identity-recognition";
import { getPlatformFeatureRollouts } from "@/lib/server/feature-flags";
import { isFeaturePublic } from "@/lib/platform-features";
import {
  circleAvatarFromMap,
  loadCircleAvatarMap,
} from "@/lib/server/circle-avatar";

const postResultTypes = new Set<SearchResultType>([
  "post",
  "market",
  "errand",
  "skills",
  "buddy",
  "lost",
  "treehole",
]);

type SearchViewer = {
  id: string;
  campusAccessStatus: typeof users.$inferSelect.campusAccessStatus;
};

type RankedResult = {
  result: SearchResultViewModel;
  rank: SearchRank;
};

function postResultType(type: typeof posts.$inferSelect.type): SearchResultType {
  if (type === "daily" || type === "circle") return "post";
  return type;
}
function typeLabel(type: SearchResultType) {
  if (type === "market") return "二手";
  if (type === "errand") return "即时互助";
  if (type === "skills") return "技能";
  if (type === "buddy") return "搭子";
  if (type === "lost") return "失物";
  if (type === "treehole") return "树洞";
  if (type === "circle") return "圈子";
  if (type === "user") return "同学";
  if (type === "place") return "校园地点";
  if (type === "action") return "功能直达";
  return "帖子";
}

function likePattern(value: string) {
  return `%${value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
}

function resolveSearchTerms(
  query: string,
  operationRules: Array<typeof searchOperationRules.$inferSelect>,
) {
  const normalized = normalizeSearchTerm(query);
  const compact = compactSearchTerm(query);
  const terms = new Set([normalized]);
  for (const rule of DEFAULT_SEARCH_SYNONYMS) {
    const values = [rule.canonicalTarget, ...rule.aliases];
    if (values.some((value) => compactSearchTerm(value) === compact)) {
      for (const value of values) terms.add(normalizeSearchTerm(value));
    }
  }
  for (const rule of operationRules) {
    if (rule.kind !== "synonym" || !rule.enabled) continue;
    const values = [rule.canonicalTarget, ...rule.aliases, ...rule.keywords];
    if (values.some((value) => compactSearchTerm(value) === compact)) {
      for (const value of values) terms.add(normalizeSearchTerm(value));
    }
  }
  return [...terms].filter(Boolean).slice(0, 8);
}

function bestRank(input: {
  originalQuery: string;
  expandedTerms: readonly string[];
  canonical: readonly string[];
  aliases?: readonly string[];
  structured?: readonly string[];
  createdAt?: string | Date | null;
  quality?: number;
  boost?: number;
}) {
  const direct = rankSearchCandidate({
    query: input.originalQuery,
    canonical: input.canonical,
    aliases: input.aliases,
    structured: input.structured,
    createdAt: input.createdAt,
    quality: input.quality,
    boost: input.boost,
  });
  const expanded = input.expandedTerms
    .filter(
      (term) => compactSearchTerm(term) !== compactSearchTerm(input.originalQuery),
    )
    .flatMap((term) => {
      const rank = rankSearchCandidate({
        query: term,
        canonical: input.canonical,
        aliases: input.aliases,
        structured: input.structured,
        createdAt: input.createdAt,
        quality: input.quality,
        boost: input.boost,
      });
      // Synonym expansion is deterministic. Re-running fuzzy matching on an
      // expanded canonical term makes nearby entities (for example every
      // teaching building for “二教”) look relevant even though the original
      // query never matched them. Typo tolerance remains on the direct query.
      if (!rank || rank.matchKind === "trigram") return [];
      return [
        {
          ...rank,
          score: Math.min(940, rank.score),
          matchKind:
            rank.matchKind === "exact_canonical"
              ? ("exact_alias" as const)
              : rank.matchKind,
        },
      ];
    });
  return [direct, ...expanded]
    .filter((item): item is SearchRank => Boolean(item))
    .sort((left, right) => right.score - left.score)[0] ?? null;
}

function withRelevance(
  result: SearchResultViewModel,
  rank: SearchRank,
): RankedResult {
  return {
    result: {
      ...result,
      relevance: {
        score: rank.score,
        matchKind: rank.matchKind,
        algorithmVersion: rank.algorithmVersion,
      },
    },
    rank,
  };
}

export async function searchCommunity(
  viewer: SearchViewer,
  input: SearchQuery,
): Promise<SearchResultPage> {
  const keyword = normalizeSearchTerm(input.query);
  if (!keyword) return { items: [], nextCursor: null };
  const limit = Math.min(Math.max(input.limit ?? 30, 1), 50);
  const offset = Math.max(Number(input.cursor) || 0, 0);
  const db = getDatabase();
  const [blockRows, operationRules] = await Promise.all([
    db
      .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
      .from(blocks)
      .where(or(eq(blocks.blockerId, viewer.id), eq(blocks.blockedId, viewer.id))),
    db.select().from(searchOperationRules),
  ]);
  const blockedIds = Array.from(
    new Set(
      blockRows.map((row) =>
        row.blockerId === viewer.id ? row.blockedId : row.blockerId,
      ),
    ),
  );
  const terms = resolveSearchTerms(keyword, operationRules);
  const patterns = terms.map(likePattern);
  const requestedType = input.type ?? "all";
  const includePosts =
    requestedType === "all" || postResultTypes.has(requestedType as SearchResultType);
  const includeUsers = requestedType === "all" || requestedType === "user";
  const includeCircles = requestedType === "all" || requestedType === "circle";
  const includePlaces = requestedType === "all" || requestedType === "place";
  const includeActions = requestedType === "all" || requestedType === "action";
  const now = new Date();
  const activeSuspension = db
    .select({ value: sql`1` })
    .from(moderationActions)
    .where(
      and(
        eq(moderationActions.subjectUserId, posts.authorId),
        eq(moderationActions.status, "active"),
        eq(moderationActions.actionType, "account_suspend"),
        lte(moderationActions.startsAt, now),
        or(isNull(moderationActions.expiresAt), gt(moderationActions.expiresAt, now)),
      ),
    );

  const [postRows, userRows, circleRows, placeRows] = await Promise.all([
    includePosts
      ? db
          .select({ post: posts, circle: circles, organization: organizations })
          .from(posts)
          .innerJoin(users, eq(users.id, posts.authorId))
          .leftJoin(circles, eq(circles.id, posts.circleId))
          .leftJoin(organizations, eq(organizations.id, posts.organizationId))
          .where(
            and(
              isNull(posts.deletedAt),
              eq(posts.publicationState, "published"),
              eq(posts.visibility, "public"),
              eq(posts.moderationVisibility, "public"),
              eq(posts.searchEligible, true),
              eq(users.lifecycleStatus, "active"),
              or(
                eq(posts.auditStatus, "approved"),
                and(
                  eq(posts.auditStatus, "pending"),
                  eq(posts.moderationRiskLevel, "LOW"),
                ),
              ),
              or(
                isNull(posts.circleId),
                and(
                  activeCircleCondition,
                  eq(circles.visibility, "public"),
                  eq(circles.auditStatus, "approved"),
                ),
              ),
              notExists(activeSuspension),
              blockedIds.length ? notInArray(posts.authorId, blockedIds) : undefined,
              requestedType !== "all" && requestedType !== "post"
                ? eq(posts.type, requestedType as typeof posts.$inferSelect.type)
                : requestedType === "post"
                  ? inArray(posts.type, ["daily", "circle"])
                  : undefined,
              or(
                ...patterns.flatMap((pattern) => [
                  ilike(posts.title, pattern),
                  ilike(posts.summary, pattern),
                  ilike(posts.body, pattern),
                  ilike(posts.locationLabel, pattern),
                  sql<boolean>`${posts.tags}::text ilike ${pattern}`,
                  sql<boolean>`${posts.featureData}::text ilike ${pattern}`,
                ]),
                ...terms.map(
                  (term) =>
                    sql<boolean>`similarity(lower(${posts.title}), lower(${term})) >= 0.28`,
                ),
              ),
            ),
          )
          .orderBy(desc(posts.createdAt))
          .limit(140)
      : Promise.resolve([]),
    includeUsers
      ? db
          .select({ user: users, profile: profiles })
          .from(users)
          .innerJoin(profiles, eq(profiles.userId, users.id))
          .where(
            and(
              eq(users.lifecycleStatus, "active"),
              eq(profiles.auditStatus, "approved"),
              blockedIds.length ? notInArray(users.id, blockedIds) : undefined,
              or(
                ...patterns.flatMap((pattern) => [
                  ilike(profiles.nickname, pattern),
                  ilike(users.handle, pattern),
                  ilike(profiles.bio, pattern),
                  ilike(profiles.college, pattern),
                  ilike(profiles.major, pattern),
                ]),
                ...terms.map(
                  (term) =>
                    sql<boolean>`greatest(similarity(lower(${profiles.nickname}), lower(${term})), similarity(lower(${users.handle}), lower(${term}))) >= 0.28`,
                ),
              ),
            ),
          )
          .limit(80)
      : Promise.resolve([]),
    includeCircles
      ? db
          .select()
          .from(circles)
          .where(
            and(
              activeCircleCondition,
              eq(circles.visibility, "public"),
              eq(circles.auditStatus, "approved"),
              blockedIds.length
                ? or(isNull(circles.ownerId), notInArray(circles.ownerId, blockedIds))
                : undefined,
              or(
                ...patterns.flatMap((pattern) => [
                  ilike(circles.name, pattern),
                  ilike(circles.description, pattern),
                  ilike(circles.category, pattern),
                ]),
                ...terms.map(
                  (term) =>
                    sql<boolean>`similarity(lower(${circles.name}), lower(${term})) >= 0.28`,
                ),
              ),
            ),
          )
          .orderBy(desc(circles.updatedAt))
          .limit(80)
      : Promise.resolve([]),
    includePlaces
      ? db
          .select()
          .from(campusPlaces)
          .where(eq(campusPlaces.enabled, true))
          .orderBy(campusPlaces.sortOrder, campusPlaces.canonicalName)
      : Promise.resolve([]),
  ]);
  const circleAvatarMap = await loadCircleAvatarMap([
    ...postRows.map(({ circle }) => circle?.avatarMediaId),
    ...circleRows.map((circle) => circle.avatarMediaId),
  ]);

  const postIds = postRows.map(({ post }) => post.id);
  const [likeRows, saveRows, commentRows] = postIds.length
    ? await Promise.all([
        db
          .select({ postId: postLikes.postId, total: count() })
          .from(postLikes)
          .where(inArray(postLikes.postId, postIds))
          .groupBy(postLikes.postId),
        db
          .select({ postId: savedPosts.postId, total: count() })
          .from(savedPosts)
          .where(inArray(savedPosts.postId, postIds))
          .groupBy(savedPosts.postId),
        db
          .select({ postId: comments.postId, total: count() })
          .from(comments)
          .where(and(inArray(comments.postId, postIds), isNull(comments.deletedAt)))
          .groupBy(comments.postId),
      ])
    : [[], [], []];
  const qualityByPost = new Map(
    postIds.map((postId) => {
      const engagement =
        Number(likeRows.find((row) => row.postId === postId)?.total ?? 0) +
        Number(saveRows.find((row) => row.postId === postId)?.total ?? 0) +
        Number(commentRows.find((row) => row.postId === postId)?.total ?? 0) * 2;
      return [postId, Math.min(20, Math.log1p(engagement) * 3)] as const;
    }),
  );

  const ranked: RankedResult[] = [];
  for (const { post, circle, organization } of postRows) {
    if (!isCampusRealLifeDiscoverable({ type: post.type, featureData: post.featureData })) continue;
    const rank = bestRank({
      originalQuery: keyword,
      expandedTerms: terms,
      canonical: [post.title],
      structured: [
        post.summary,
        post.body,
        post.locationLabel,
        ...post.tags,
        ...Object.values(post.featureData).flatMap((value) =>
          Array.isArray(value) ? value : typeof value === "string" ? [value] : [],
        ),
      ],
      createdAt: post.createdAt,
      quality: qualityByPost.get(post.id),
    });
    if (!rank) continue;
    const type = postResultType(post.type);
    const feature = !["daily", "circle"].includes(post.type);
    ranked.push(
      withRelevance(
        {
          id: post.id,
          type,
          originKind: organization ? "organization" : circle ? "circle" : feature ? "feature" : "daily",
          title: post.title,
          subtitle: post.summary || post.body,
          href: `/posts/${post.id}`,
          badge: organization?.name ?? circle?.name ?? typeLabel(type),
          sourceName: organization?.name ?? circle?.name ?? (feature ? typeLabel(type) : "校园日常"),
          sourceHref: organization
            ? `/organizations/${organization.slug}`
            : circle
              ? `/circles/${circle.slug}`
              : undefined,
          sourceAvatarUrl: circle
            ? circleAvatarFromMap(circle.avatarMediaId, circleAvatarMap)?.publicUrl ?? null
            : null,
          createdAt: post.createdAt.toISOString(),
        },
        rank,
      ),
    );
  }

  const userIdentityMap = await getPublicIdentitySummary(
    userRows.map(({ user }) => user.id),
  );
  for (const { user, profile } of userRows) {
    const rank = bestRank({
      originalQuery: keyword,
      expandedTerms: terms,
      canonical: [profile.nickname, user.handle],
      structured: [profile.bio, profile.college, profile.major ?? ""],
      createdAt: user.createdAt,
    });
    if (!rank) continue;
    ranked.push(
      withRelevance(
        {
          id: user.id,
          type: "user",
          title: profile.nickname,
          subtitle: profile.bio || `@${user.handle}`,
          href: user.id === viewer.id ? "/me" : `/profile/${user.id}`,
          badge: `@${user.handle}`,
          originKind: "user",
          sourceName: "同学",
          identityStatus: publicIdentityAccessStatus(
            userIdentityMap.get(user.id),
          ),
          identityMark: userIdentityMap.get(user.id) ?? null,
          createdAt: user.createdAt.toISOString(),
        },
        rank,
      ),
    );
  }

  for (const circle of circleRows) {
    const rank = bestRank({
      originalQuery: keyword,
      expandedTerms: terms,
      canonical: [circle.name],
      structured: [circle.category, circle.description],
      createdAt: circle.createdAt,
    });
    if (!rank) continue;
    ranked.push(
      withRelevance(
        {
          id: circle.id,
          type: "circle",
          title: circle.name,
          subtitle: circle.description,
          href: `/circles/${circle.slug}?from=%2Fsearch`,
          badge: circle.official ? "功能圈" : "同学圈",
          originKind: "circle",
          sourceName: circle.category,
          avatarUrl:
            circleAvatarFromMap(circle.avatarMediaId, circleAvatarMap)?.publicUrl ?? null,
          createdAt: circle.createdAt.toISOString(),
        },
        rank,
      ),
    );
  }

  for (const place of placeRows) {
    const rank = bestRank({
      originalQuery: keyword,
      expandedTerms: terms,
      canonical: [place.canonicalName],
      aliases: place.aliases,
      structured: [place.campus, place.address, place.category],
      createdAt: place.verifiedAt ?? place.updatedAt,
    });
    if (!rank) continue;
    ranked.push(
      withRelevance(
        {
          id: place.id,
          type: "place",
          originKind: "place",
          title: place.canonicalName,
          subtitle: [
            place.campus,
            place.address,
            place.aliases.length ? `别名：${place.aliases.join("、")}` : "",
          ]
            .filter(Boolean)
            .join(" · "),
          href: `/search?q=${encodeURIComponent(place.canonicalName)}&type=post`,
          badge: typeLabel("place"),
          sourceName: place.category,
          createdAt: (place.verifiedAt ?? place.updatedAt).toISOString(),
        },
        rank,
      ),
    );
  }

  if (includeActions) {
    const actionOverrides: SearchActionOverride[] = operationRules
      .filter((rule) => rule.kind === "action")
      .map((rule) => ({
        key: rule.key,
        aliases: rule.aliases,
        keywords: rule.keywords,
        boost: rule.boost,
        enabled: rule.enabled,
      }));
    const featureRollouts = await getPlatformFeatureRollouts();
    const actionMatches = findSearchActions(keyword, actionOverrides).filter(
      ({ action }) =>
        action.key === "find-buddy"
          ? isFeaturePublic(featureRollouts, "buddy")
          : action.key === "publish-help"
            ? isFeaturePublic(featureRollouts, "campusHelp")
            : true,
    );
    const requiredCapabilities = [
      ...new Set(
        actionMatches
          .map(({ action }) => action.requiredCapability)
          .filter((key): key is NonNullable<typeof key> => Boolean(key)),
      ),
    ];
    const policyRows = requiredCapabilities.length
      ? await db
          .select()
          .from(capabilityPolicies)
          .where(inArray(capabilityPolicies.key, requiredCapabilities))
      : [];
    const policyByKey = new Map(policyRows.map((policy) => [policy.key, policy]));
    for (const { action, rank } of actionMatches) {
      const policy = action.requiredCapability
        ? policyByKey.get(action.requiredCapability) ??
          DEFAULT_CAPABILITY_POLICIES[action.requiredCapability]
        : null;
      const disabled = Boolean(policy && !policy.enabled);
      const needsCampusIdentity = Boolean(
        policy &&
          policy.minimumTrust === "campus_verified" &&
          viewer.campusAccessStatus !== "approved",
      );
      const available = !disabled && !needsCampusIdentity;
      ranked.push(
        withRelevance(
          {
            id: action.key,
            type: "action",
            originKind: "action",
            title: action.title,
            subtitle: available
              ? action.description
              : disabled
                ? "该功能当前由平台暂时关闭。"
                : "完成广外在校生认证后即可使用；其他社区功能不受影响。",
            href: available
              ? action.route
              : needsCampusIdentity
                ? "/settings/verification"
                : action.route,
            badge: typeLabel("action"),
            sourceName: "功能直达",
            action: {
              key: action.key,
              icon: action.icon,
              category: action.category,
              available,
              reason: disabled
                ? "功能暂时关闭"
                : needsCampusIdentity
                  ? "需要广外在校生认证"
                  : undefined,
              ctaLabel: available
                ? "立即前往"
                : needsCampusIdentity
                  ? "去完成认证"
                  : "查看状态",
            },
          },
          rank,
        ),
      );
    }
  }

  ranked.sort(
    (left, right) =>
      right.rank.score - left.rank.score ||
      Date.parse(right.result.createdAt ?? "") - Date.parse(left.result.createdAt ?? "") ||
      `${left.result.type}:${left.result.id}`.localeCompare(
        `${right.result.type}:${right.result.id}`,
      ),
  );
  const items = ranked.slice(offset, offset + limit).map((item) => item.result);
  if (offset === 0) {
    await recordAnonymousSearchAggregate({
      query: keyword,
      resultCount: ranked.length,
      topResultType: ranked[0]?.result.type ?? null,
      actionHit: ranked.some((item) => item.result.type === "action"),
    });
  }
  return {
    items,
    nextCursor: offset + limit < ranked.length ? String(offset + limit) : null,
  };
}
