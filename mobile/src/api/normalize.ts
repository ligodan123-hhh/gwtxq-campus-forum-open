/**
 * Map server rows onto the view models the screens render.
 *
 * This deliberately mirrors `lib/community/server-feed-normalizer.ts` on the web
 * client, because the API returns raw domain rows and both clients are
 * responsible for the same projection. Keeping the two in step is what lets the
 * app reuse the API verbatim instead of asking the server for a mobile dialect.
 *
 * Ordering note: `viewer.owner` arrives as a boolean from the server; the app's
 * `isOwn` mirrors it so the composer can offer edit/delete affordances.
 */
import type {
  AccountDesignationType,
  CircleMember,
  CircleMemberPage,
  CirclePostPage,
  CircleViewModel,
  ContentViewModel,
  MessageViewModel,
  PostCommentViewModel,
  ProfileViewModel,
} from "./types";
import type { ServerComment, ServerFeedItem, ServerMessage, ServerProfile, ServerRemoteMedia } from "./server-types";
import { ApiError } from "./envelope";

function profileMediaUrl(media: ServerRemoteMedia | null | undefined) {
  return media && "publicUrl" in media ? media.publicUrl ?? null : media?.url ?? null;
}

/** 服务端返回的账号身份标识是字符串数组，这里收窄成三端共用的联合类型。 */
function normalizeDesignations(values: string[] | null | undefined): AccountDesignationType[] {
  if (!values?.length) return [];
  return values.filter(
    (value): value is AccountDesignationType =>
      value === "platform_official" || value === "verified_creator" || value === "campus_institution",
  );
}

export function toProfileViewModel(profile: ServerProfile): ProfileViewModel {
  const id = profile.userId ?? profile.id;
  if (!id) throw new Error("用户资料缺少标识，请重新加载。");
  return {
    ...profile,
    id,
    avatarUrl: "avatar" in profile ? profileMediaUrl(profile.avatar) : profile.avatarUrl ?? null,
    coverUrl: "cover" in profile ? profileMediaUrl(profile.cover) : profile.coverUrl ?? null,
  };
}

export function toMessageViewModel(message: ServerMessage): MessageViewModel {
  if (!message.media) {
    const { media, ...textMessage } = message;
    return textMessage;
  }
  return {
    ...message,
    media: message.media.map(media => ({
      id: media.id,
      url: "publicUrl" in media ? media.publicUrl ?? "" : media.url ?? "",
      type: media.mimeType ?? media.type ?? "image",
      width: media.width ?? undefined,
      height: media.height ?? undefined,
    })),
  };
}

export function toCircleViewModel(item: CircleViewModel): CircleViewModel {
  return {
    ...item,
    pinnedPostIds: Array.isArray(item.pinnedPostIds)
      ? item.pinnedPostIds.filter(id => typeof id === "string" && id.length > 0)
      : undefined,
  };
}

/** The first page owns the pin order; later time pages may repeat those posts. */
export function mergeCirclePostPages(pages: CirclePostPage[]): ContentViewModel[] {
  const seen = new Set<string>();
  return [...(pages[0]?.pinnedItems ?? []), ...pages.flatMap(page => page.items)].filter(item => {
    if (seen.has(item.contentId)) return false;
    seen.add(item.contentId);
    return true;
  });
}

export function circleCapabilities(circle?: CircleViewModel) {
  const active = circle?.lifecycleStatus === "active";
  return {
    active,
    canBrowseMembers: active && Boolean(circle?.viewer.joined),
    canPost: active && Boolean(circle?.viewer.joined),
    canManage: Boolean(circle?.viewer.owner || circle?.viewer.role === "admin"),
  };
}

export function canRemoveCircleMember(circle: CircleViewModel, targetRole: string): boolean {
  const access = circleCapabilities(circle);
  return access.active && access.canManage && targetRole !== "owner" && (circle.viewer.owner || targetRole === "member");
}

export function circleMembersPermissionDenied(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 409);
}

export function circleMemberPermissionError(previous: ApiError | null, error: unknown, loadedSuccessfully: boolean): ApiError | null {
  if (circleMembersPermissionDenied(error)) return error as ApiError;
  return loadedSuccessfully ? null : previous;
}

export function circleVisibleMembers(circle: CircleViewModel | undefined, pages: CircleMemberPage[], error: unknown): CircleMember[] {
  if (!circleCapabilities(circle).canBrowseMembers || circleMembersPermissionDenied(error)) return circle?.members ?? [];
  return Array.from(new Map(pages.flatMap(page => page.items).map(member => [member.userId, member])).values());
}

export function confirmCircleMembership(result: { joined?: boolean }, expected: boolean): boolean {
  if (result.joined !== expected) throw new Error("服务器尚未确认圈子关系，请刷新后重试。");
  return result.joined;
}

export async function executeCircleArchiveRequest(circle: CircleViewModel, request: () => Promise<unknown>): Promise<CircleViewModel> {
  const acknowledgement = await request();
  if (!acknowledgement || typeof acknowledgement !== "object" || !("id" in acknowledgement) || acknowledgement.id !== circle.id || !("lifecycleStatus" in acknowledgement) || acknowledgement.lifecycleStatus !== "archived") {
    throw new Error("服务器尚未确认圈子关闭，请刷新后重试。");
  }
  return { ...circle, lifecycleStatus: "archived" };
}

export function canRequestCirclePage(state: {
  enabled: boolean;
  armed: boolean;
  hasNextPage: boolean;
  isFetching: boolean;
  isFetchNextPageError: boolean;
  isRefetchError: boolean;
}): boolean {
  return state.enabled && state.armed && state.hasNextPage && !state.isFetching && !state.isFetchNextPageError && !state.isRefetchError;
}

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

function serverKind(type: string): ContentViewModel["kind"] {
  if (type === "circle") return "circle";
  if (type === "market") return "market";
  if (type === "buddy") return "buddy";
  if (type === "treehole") return "treehole";
  if (type === "post") return "post";
  return "post";
}

function shortId(id: string) {
  return id.replace(/-/g, "").slice(0, 12);
}

/** Server media rows are inconsistent about which field carries the URL. */
export function mediaUrl(media: ServerRemoteMedia): string | null {
  return media.publicUrl ?? media.url ?? null;
}

export function mediaId(media: ServerRemoteMedia): string {
  return media.mediaId ?? media.id ?? "";
}

/** Build a one-line meta string from feature data, matching the web client. */
function remoteSummaryMeta(item: ServerFeedItem) {
  const data = item.featureData ?? {};
  const pick = (...keys: string[]) =>
    keys
      .map((k) => data[k])
      .find((v): v is string => typeof v === "string" && v.trim().length > 0)
      ?.trim();
  const values = [
    item.type === "market" ? undefined : pick("price"),
    pick("condition"),
    pick("reward"),
    pick("deadline"),
    pick("location"),
    pick("pickupSpot"),
  ].filter((v): v is string => Boolean(v));
  return values.slice(0, 2).join(" · ") || undefined;
}

export function toContentViewModel(item: ServerFeedItem): ContentViewModel {
  const isFeature = Object.hasOwn(featureNames, item.type);
  const featureType = isFeature ? (item.type as ContentViewModel["featureType"]) : undefined;
  const sourceSlug = item.circle?.slug ?? (featureType ? featureSlugs[featureType] : undefined);
  const sourceName = item.circle?.name ?? (featureType ? featureNames[featureType] : "校园同学圈");
  const anonymous = item.anonymous === true;
  const authorName = anonymous ? "匿名同学" : (item.author?.nickname ?? "同学");
  const mediaCount = item.media?.length ?? 0;
  const presentation =
    (item.featureData?.__presentation as string) === "text"
      ? "text"
      : isFeature
        ? "feature"
        : mediaCount === 0
          ? "text"
          : "media";
  const sourceType = item.circle ? "circle" : featureType ? "feature" : "hall";

  return {
    contentId: item.id,
    status: item.status,
    feedId: item.id,
    detailHref: `/posts/${item.id}`,
    commentHref: `/posts/${item.id}#comments`,
    kind: serverKind(item.type),
    featureType,
    title: item.title,
    summary: item.summary,
    body: item.body,
    hasExplicitTitle: item.featureData?.__hasExplicitTitle !== false,
    presentation,
    source: {
      type: sourceType,
      name: sourceName,
      slug: sourceSlug,
      avatarUrl: item.circle?.avatarUrl ?? null,
      closed: item.circle?.lifecycleStatus === "archived",
    },
    origin: {
      kind: anonymous
        ? "anonymous"
        : sourceType === "circle"
          ? "circle"
          : sourceType === "feature"
            ? "feature"
            : "daily",
      label: sourceName,
      name: sourceName,
      href: sourceSlug ? `/circles/${sourceSlug}` : undefined,
      tone: "teal",
    },
    author: {
      id: anonymous ? "" : (item.author?.id ?? ""),
      name: authorName,
      handle: anonymous ? undefined : item.author?.handle,
      initials: anonymous ? "匿" : (item.author?.initials ?? "?"),
      profileHref: anonymous
        ? `/posts/${item.id}`
        : (item.author?.profileHref || `/profile/${item.author?.id ?? ""}`),
      avatarUrl: anonymous ? null : (item.author?.avatarUrl ?? null),
      anonymous,
      identityStatus: anonymous ? "unverified" : ((item.author?.campusAccessStatus as never) ??
        (item.author?.campusVerified ? "approved" : "unverified")),
      verified: !anonymous && Boolean(item.author?.campusVerified),
      limited: anonymous || !item.author?.campusVerified,
      following: !anonymous && Boolean(item.author?.following),
      subjectType: item.author?.subjectType ?? "user",
      identityMark: anonymous ? null : (item.author?.identityMark ?? null),
      primaryBadge: anonymous ? null : (item.author?.primaryBadge ?? null),
      communityRole: anonymous ? null : (item.author?.communityRole ?? null),
      designations: anonymous ? [] : normalizeDesignations(item.author?.designations),
    },
    createdAt: item.createdAt,
    createdAtIso: item.createdAt,
    tags: item.tags ?? [],
    visualTone: tones[Math.abs((item.id.charCodeAt(0) || 0) + (shortId(item.id).charCodeAt(0) || 0)) % tones.length],
    meta: featureType ? featureNames[featureType] : item.circle ? "圈子" : "日常",
    summaryMeta: remoteSummaryMeta(item),
    marketPricing:
      item.type === "market"
        ? {
            sale: String(item.featureData?.price ?? ""),
            original: item.featureData?.originalPrice
              ? String(item.featureData.originalPrice)
              : undefined,
          }
        : undefined,
    featureData: item.featureData ?? null,
    bodyMedia: (item.media ?? []).map(toMediaRef).filter((m) => m.publicUrl),
    media: (item.media ?? []).map(toMediaRef),
    mediaCount,
    interaction: {
      liked: Boolean(item.viewer?.liked),
      saved: Boolean(item.viewer?.saved),
      likeCount: item.stats?.likes ?? 0,
      saveCount: item.stats?.saves ?? 0,
      commentCount: item.stats?.comments ?? 0,
    },
    commentPermission: item.commentPermission,
    anonymous,
    isOwn: Boolean(item.viewer?.owner),
  };
}

function toMediaRef(media: ServerRemoteMedia) {
  return {
    id: mediaId(media),
    publicUrl: mediaUrl(media),
    width: media.width ?? null,
    height: media.height ?? null,
  };
}

export function toCommentViewModel(comment: ServerComment): PostCommentViewModel {
  const anonymous = comment.anonymous === true || !comment.author;
  return {
    id: comment.id,
    postId: comment.postId ?? "",
    parentId: comment.parentId ?? null,
    body: comment.body,
    media: !comment.deleted && comment.media ? toMediaRef(comment.media) : null,
    createdAt: comment.createdAt,
    author: {
      id: anonymous ? "" : comment.author?.id ?? "",
      name: anonymous ? "匿名同学" : (comment.author?.nickname ?? "同学"),
      handle: anonymous ? undefined : comment.author?.handle,
      initials: anonymous ? "匿" : comment.author?.initials ?? "匿",
      profileHref: anonymous ? "" : comment.author?.profileHref ?? `/profile/${comment.author?.id ?? ""}`,
      avatarUrl: anonymous ? null : comment.author?.avatarUrl ?? null,
      anonymous,
      identityStatus: anonymous ? "unverified" : (comment.author?.campusAccessStatus as never) ?? "unverified",
      verified: !anonymous && Boolean(comment.author?.campusVerified),
      limited: anonymous || !comment.author?.campusVerified,
      following: !anonymous && Boolean(comment.author?.following),
      subjectType: anonymous ? "user" : comment.author?.subjectType ?? "user",
      identityMark: anonymous ? null : (comment.author?.identityMark ?? null),
      primaryBadge: anonymous ? null : (comment.author?.primaryBadge ?? null),
      communityRole: anonymous ? null : (comment.author?.communityRole ?? null),
      designations: anonymous ? [] : normalizeDesignations(comment.author?.designations),
    },
    likeCount: comment.stats?.likes ?? comment.likeCount ?? comment.likes ?? 0,
    liked: Boolean(comment.viewer?.liked ?? comment.liked ?? comment.viewerLiked),
    replies: (comment.replies ?? []).map(toCommentViewModel),
    canDelete: comment.viewer?.owner === true && !comment.deleted,
    deleted: Boolean(comment.deleted),
    pending: Boolean(comment.pending),
  };
}
