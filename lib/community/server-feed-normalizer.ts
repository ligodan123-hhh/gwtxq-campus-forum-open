import { formatCampusDateTime } from "@/lib/campus-time";
import { buildContentOrigin } from "@/lib/community/content-origin";
import type {
  ContentKind,
  ContentViewModel,
  ServerFeedItem,
} from "@/lib/community/types";
import { buildMarketPricing } from "@/lib/market-pricing";
import { formatRelativeTime } from "@/lib/utils";

const featureNames: Record<string, string> = {
  market: "二手市场",
  errand: "校园即时互助",
  skills: "同校技能服务",
  buddy: "寻找搭子",
  lost: "失物招领互助",
  treehole: "树洞与吐槽",
};

const featureSlugs: Record<string, string> = {
  market: "market",
  errand: "errand",
  skills: "skills",
  buddy: "buddy",
  lost: "lost-found",
  treehole: "treehole",
};

const tones = ["teal", "blue", "mint", "gold", "coral"] as const;

function serverKind(type: string): ContentKind {
  if (type === "circle") return "circle";
  if (type === "market") return "market";
  if (type === "buddy") return "buddy";
  if (type === "treehole") return "treehole";
  return "post";
}

function positiveNumber(value: unknown) {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : undefined;
}

function buddyTicket(item: ServerFeedItem): ContentViewModel["ticket"] {
  if (item.type !== "buddy") return undefined;
  const data = item.featureData;
  const startsAt = typeof data.startsAt === "string" && data.startsAt.trim() ? data.startsAt : undefined;
  const place =
    item.campusPlace?.canonicalName ??
    (typeof data.location === "string" && data.location.trim() ? data.location.trim() : undefined) ??
    item.locationLabel ??
    undefined;
  return {
    startsAt,
    place,
    currentPeople: positiveNumber(data.currentPeople),
    targetPeople: positiveNumber(data.targetPeople),
  };
}

function remoteSummaryMeta(item: ServerFeedItem) {
  const data = item.featureData;
  const values = [
    { value: item.type === "market" ? undefined : data.price, temporal: false },
    { value: data.condition, temporal: false },
    { value: data.reward, temporal: false },
    { value: data.deadline, temporal: true },
    { value: data.location, temporal: false },
    { value: data.pickupSpot, temporal: false },
  ].flatMap(({ value, temporal }) => {
    if (typeof value !== "string" || !value.trim()) return [];
    return [temporal ? formatCampusDateTime(value) : value.trim()];
  });
  return values.slice(0, 2).join(" · ") || undefined;
}

export function fromServerFeedItem(item: ServerFeedItem): ContentViewModel {
  const isFeature = Object.hasOwn(featureNames, item.type);
  const featureType = isFeature
    ? (item.type as ContentViewModel["featureType"])
    : undefined;
  const sourceSlug =
    item.circle?.slug ?? (featureType ? featureSlugs[featureType] : undefined);
  const sourceName =
    item.circle?.name ??
    (featureType ? featureNames[featureType] : "校园同学圈");
  const mediaType = item.media.length > 0 ? "image" : "text";
  const presentation =
    item.featureData.__presentation === "text"
      ? "text"
      : isFeature
        ? "feature"
        : mediaType === "text"
          ? "text"
          : "media";
  const anonymous = item.anonymous === true;
  const authorName = anonymous ? "匿名同学" : item.author.nickname;
  const authorHref = anonymous
    ? `/posts/${item.id}`
    : (item.author.profileHref || `/profile/${item.author.id}`);
  const sourceType = item.circle ? "circle" : featureType ? "feature" : "hall";
  const sourceClosed = item.circle?.lifecycleStatus === "archived";

  return {
    contentId: item.id,
    feedId: item.id,
    detailHref: `/posts/${item.id}`,
    commentHref: `/posts/${item.id}?focus=comments#comments`,
    kind: serverKind(item.type),
    featureType,
    title: item.title,
    summary: item.summary,
    body: item.body,
    hasExplicitTitle: item.featureData.__hasExplicitTitle !== false,
    presentation,
    source: {
      type: sourceType,
      name: sourceName,
      slug: sourceSlug,
      avatarUrl: item.circle?.avatarUrl ?? null,
      closed: sourceClosed,
    },
    origin: buildContentOrigin({
      anonymous,
      organization: item.author.subjectType === "organization",
      sourceType,
      sourceName,
      sourceSlug,
      sourceAvatarUrl: item.circle?.avatarUrl ?? null,
      sourceClosed,
      authorName,
      authorHref,
    }),
    author: {
      id: anonymous ? "" : item.author.id,
      name: authorName,
      handle: anonymous ? undefined : item.author.handle,
      initials: anonymous ? "匿" : item.author.initials,
      profileHref: authorHref,
      avatarUrl: anonymous ? null : item.author.avatarUrl,
      anonymous,
      identityStatus: anonymous
        ? "unverified"
        : item.author.campusAccessStatus ??
          (item.author.campusVerified ? "approved" : "unverified"),
      verified: !anonymous && item.author.campusVerified,
      limited: anonymous || !item.author.campusVerified,
      primaryBadge: anonymous ? undefined : (item.author.primaryBadge ?? undefined),
      following: !anonymous && item.author.following,
      subjectType: item.author.subjectType ?? "user",
      identityMark: anonymous ? null : item.author.identityMark,
      growthStage: item.author.growthStage,
      membershipTier: anonymous ? null : item.author.membershipTier,
      communityRole: anonymous ? null : item.author.communityRole,
      designations: anonymous ? [] : (item.author.designations ?? []),
    },
    coauthors: item.coauthors,
    createdAt: formatRelativeTime(item.createdAt),
    createdAtIso: item.createdAt,
    tags: item.tags,
    visualTone: tones[Math.abs(item.id.charCodeAt(0) || 0) % tones.length],
    meta: featureType
      ? featureNames[featureType]
      : item.circle
        ? "圈子"
        : "日常",
    summaryMeta: remoteSummaryMeta(item),
    ticket: buddyTicket(item),
    marketPricing:
      item.type === "market"
        ? buildMarketPricing(
            item.featureData.price,
            item.featureData.originalPrice,
          )
        : undefined,
    publishing: {
      commentPermission: item.commentPermission ?? "everyone",
      contentDisclosure: item.contentDisclosure ?? "original",
      sourceNote: item.sourceNote,
      locationLabel: item.locationLabel,
      campusPlace: item.campusPlace
        ? {
            id: item.campusPlace.id,
            canonicalName: item.campusPlace.canonicalName,
            campus: item.campusPlace.campus,
            category: item.campusPlace.category,
          }
        : null,
    },
    media: {
      type: mediaType,
      placeholder: `${sourceName}内容图片`,
      localAssetIds: [],
      remote: item.media,
    },
    interactions: {
      liked: item.viewer.liked,
      saved: item.viewer.saved,
      likeCount: item.stats.likes,
      saveCount: item.stats.saves,
      commentCount: item.stats.comments,
    },
    viewer: {
      owner: item.viewer.owner,
      participant: false,
      canInteract: true,
    },
  };
}
