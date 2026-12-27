import { getProfileHref } from "@/components/profile-avatar-link";
import { getCampusCapabilities } from "@/lib/campus-capabilities";
import { getPrimaryBadgeView } from "@/lib/badges";
import {
  getAllUsers,
  getCurrentUserId,
  type HomeFeedItem,
} from "@/lib/mock-data";
import {
  getCircleFromStore,
  getProfileById,
  getViewerCapabilities,
  type MockFunctionPost,
  type MockStoreState,
} from "@/lib/mock-store";
import { buildMarketPricing } from "@/lib/market-pricing";
import { getPostCommentHref, getPostDetailHref } from "@/lib/post-routes";
import { identityMarkFromVerificationRecords } from "@/lib/identity-recognition";
import { buildContentOrigin } from "@/lib/community/content-origin";
import type { ContentViewModel } from "@/lib/community/types";

export function fromMockFeedItem(state: MockStoreState, item: HomeFeedItem): ContentViewModel {
  const viewerId = getCurrentUserId();
  const capabilities = getViewerCapabilities(state, item, viewerId);
  const profile = getProfileById(state, item.authorId);
  const user = getAllUsers().find((candidate) => candidate.id === item.authorId);
  const viewer = getAllUsers().find((candidate) => candidate.id === viewerId);
  const badge = item.anonymous && !capabilities.isOwner
    ? undefined
    : getPrimaryBadgeView(state, item.authorId);
  const sourceType = item.sourceType ?? (item.sourceSlug ? "circle" : "hall");
  const sourceCircle =
    sourceType === "circle" && item.sourceSlug
      ? getCircleFromStore(state, item.sourceSlug)
      : undefined;
  const marketData =
    item.featureType === "market" && "functionData" in item
      ? (item as MockFunctionPost).functionData
      : null;
  const communityRole = sourceCircle
    ? sourceCircle.ownerId === item.authorId
      ? {
          role: "owner" as const,
          label: "圈主" as const,
          scope: sourceCircle.name,
        }
      : sourceCircle.adminIds?.includes(item.authorId)
        ? {
            role: "admin" as const,
            label: "圈管理员" as const,
            scope: sourceCircle.name,
          }
        : null
    : null;
  const anonymous = Boolean(item.anonymous && !capabilities.isOwner);
  const authorName = anonymous ? "匿名同学" : item.authorName;
  const authorHref = getProfileHref(item.authorId);
  const coauthors = anonymous
    ? []
    : (item.coauthorIds ?? []).flatMap((userId) => {
        const coauthor = getProfileById(state, userId);
        return coauthor
          ? [{
              accountId: userId,
              name: coauthor.nickname,
              profileHref: getProfileHref(userId),
            }]
          : [];
      });

  return {
    contentId: item.detailId,
    feedId: item.id,
    detailHref: getPostDetailHref(item),
    commentHref: getPostCommentHref(item),
    kind: item.kind,
    featureType: item.featureType,
    title: item.title,
    summary: item.excerpt,
    hasExplicitTitle: item.hasExplicitTitle !== false,
    presentation: item.presentation ?? (item.mediaType === "text" ? "text" : item.featureType ? "feature" : "media"),
    source: {
      type: sourceType,
      name: item.source || "校园同学圈",
      slug: item.sourceSlug,
      avatarUrl: sourceCircle?.avatarUrl ?? null,
      closed: sourceCircle?.lifecycleStatus === "archived",
    },
    origin: buildContentOrigin({
      anonymous,
      organization: false,
      sourceType,
      sourceName: item.source || "校园同学圈",
      sourceSlug: item.sourceSlug,
      sourceAvatarUrl: sourceCircle?.avatarUrl ?? null,
      sourceClosed: sourceCircle?.lifecycleStatus === "archived",
      authorName,
      authorHref,
    }),
    author: {
      id: item.authorId,
      name: authorName,
      handle: anonymous ? undefined : profile?.handle.replace(/^@/, ""),
      initials: anonymous ? "匿" : item.authorInitials,
      profileHref: authorHref,
      anonymous,
      identityStatus: user?.campusAccessStatus ?? "unverified",
      verified: Boolean(profile?.verified),
      limited: Boolean(item.limitedAuthor || (user && user.campusAccessStatus !== "approved")),
      primaryBadge: badge
        ? badge
        : undefined,
      following: state.followingIds.includes(item.authorId),
      subjectType: "user",
      identityMark: anonymous
        ? null
        : identityMarkFromVerificationRecords(
            item.authorId,
            user?.identityVerifications,
            user?.campusAccessStatus,
          ),
      communityRole: anonymous ? null : communityRole,
    },
    coauthors,
    createdAt: item.createdAt,
    createdAtIso: item.createdAtIso,
    tags: item.tags,
    visualTone: item.visualTone,
    meta: item.meta,
    summaryMeta: marketData
      ? [marketData.condition, marketData.location]
          .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
          .join(" · ") || undefined
      : item.summaryMeta,
    marketPricing: marketData
      ? buildMarketPricing(marketData.price, marketData.originalPrice)
      : undefined,
    publishing: {
      commentPermission: item.commentPermission ?? "everyone",
      contentDisclosure: item.contentDisclosure ?? "original",
      sourceNote: item.sourceNote,
      locationLabel: item.locationLabel,
      campusPlace: null,
    },
    media: {
      type: item.mediaType,
      placeholder: item.mediaPlaceholder,
      localAssetIds: item.mediaAssetIds ?? [],
      remote: [],
    },
    interactions: {
      liked: state.likedPostIds.includes(item.detailId),
      saved: state.savedPostIds.includes(item.detailId),
      likeCount: item.stats.likes,
      saveCount: item.stats.saves,
      commentCount: item.stats.comments,
    },
    viewer: {
      owner: capabilities.isOwner,
      participant: capabilities.isParticipant,
      canInteract: getCampusCapabilities({
        emailVerified: viewer?.emailVerified ?? true,
        campusAccessStatus: viewer?.campusAccessStatus ?? "approved",
      }).canInteract,
    },
  };
}

export { fromServerFeedItem } from "@/lib/community/server-feed-normalizer";
