import type { CircleFeatureType, Circle } from "@/lib/mock-data";
import type { NameplateBadge } from "@/components/badge-nameplate";
import type { MembershipTier } from "@/lib/membership";
import type { CampusAccessStatus } from "@/lib/campus-capabilities";
import type { GrowthStage, IdentityMarkViewModel } from "@/lib/identity-recognition";
import type { GrowthMutationFeedback } from "@/lib/growth-feedback";
import type { AccountDesignationType } from "@/lib/community-ops";

export type HomeFeedMode = "推荐" | "关注" | "最新";

export type CommunityRoleMarkViewModel = {
  role: "owner" | "admin";
  label: "圈主" | "圈管理员";
  scope: string;
};

export type HomeContentFilter =
  | "全部"
  | "日常"
  | "圈子"
  | "搭子"
  | "闲置"
  | "跑腿"
  | "互助"
  | "失物"
  | "技能"
  | "树洞";

export type ContentKind =
  | "post"
  | "circle"
  | "buddy"
  | "market"
  | "game"
  | "treehole"
  | "topic";

export type PostInteractionState = {
  liked: boolean;
  saved: boolean;
  likeCount: number;
  saveCount: number;
  commentCount: number;
};

export type PostInteractionPatch = {
  contentId: string;
  liked?: boolean;
  saved?: boolean;
  likeCount?: number;
  saveCount?: number;
  commentCount?: number;
};

export type MarketPricingViewModel = {
  sale: string;
  original?: string;
};

export type ContentReportInput = {
  reason: string;
  detail: string;
  idempotencyKey: string;
};

export type ContentReportReceipt = {
  id: string;
  caseId?: string | null;
};

export type SearchResultType =
  | "post"
  | "circle"
  | "market"
  | "errand"
  | "skills"
  | "buddy"
  | "lost"
  | "treehole"
  | "user"
  | "place"
  | "action";

export type SearchResultViewModel = {
  id: string;
  type: SearchResultType;
  originKind?: "daily" | "circle" | "organization" | "feature" | "user" | "place" | "action";
  title: string;
  subtitle: string;
  href: string;
  badge: string;
  sourceName?: string;
  sourceHref?: string;
  avatarUrl?: string | null;
  sourceAvatarUrl?: string | null;
  identityStatus?: CampusAccessStatus;
  identityMark?: IdentityMarkViewModel | null;
  createdAt?: string;
  relevance?: {
    score: number;
    matchKind:
      | "exact_canonical"
      | "exact_alias"
      | "prefix"
      | "structured_field"
      | "substring"
      | "trigram";
    algorithmVersion: string;
  };
  action?: {
    key: string;
    icon: string;
    category: string;
    available: boolean;
    reason?: string;
    ctaLabel: string;
  };
};

export type SearchQuery = {
  query: string;
  type?: "all" | SearchResultType;
  limit?: number;
  cursor?: string | null;
};

export type SearchResultPage = {
  items: SearchResultViewModel[];
  nextCursor: string | null;
};

export type ContentRemoteMedia = {
  id: string;
  publicUrl: string | null;
  width?: number | null;
  height?: number | null;
};

export type ContentOriginViewModel = {
  kind: "daily" | "circle" | "organization" | "feature" | "anonymous";
  label: string;
  name: string;
  href?: string;
  avatarUrl?: string | null;
  tone: "neutral" | "circle" | "organization" | "feature";
  closed?: boolean;
};

export type ContentViewModel = {
  contentId: string;
  feedId: string;
  detailHref: string;
  commentHref: string;
  kind: ContentKind;
  featureType?: CircleFeatureType;
  title: string;
  summary: string;
  body?: string;
  hasExplicitTitle: boolean;
  presentation: "text" | "media" | "feature";
  source: {
    type: "hall" | "circle" | "feature";
    name: string;
    slug?: string;
    avatarUrl?: string | null;
    closed?: boolean;
  };
  /** Derived publishing context. Optional only for legacy serialized content. */
  origin?: ContentOriginViewModel;
  author: {
    id: string;
    name: string;
    handle?: string;
    initials: string;
    profileHref: string;
    avatarUrl?: string | null;
    anonymous: boolean;
    identityStatus: CampusAccessStatus;
    verified: boolean;
    limited: boolean;
    primaryBadge?: NameplateBadge;
    following: boolean;
    subjectType?: "user" | "organization";
    identityMark?: IdentityMarkViewModel | null;
    growthStage?: GrowthStage;
    membershipTier?: MembershipTier | null;
    communityRole?: CommunityRoleMarkViewModel | null;
    designations?: AccountDesignationType[];
  };
  coauthors?: Array<{
    accountId: string;
    name: string;
    profileHref: string;
  }>;
  createdAt: string;
  createdAtIso?: string;
  tags: string[];
  visualTone: Circle["accent"];
  meta: string;
  summaryMeta?: string;
  marketPricing?: MarketPricingViewModel;
  /** 搭子票根：开始时间、地点与名额，仅搭子内容有 */
  ticket?: {
    startsAt?: string;
    place?: string;
    currentPeople?: number;
    targetPeople?: number;
  };
  publishing?: {
    commentPermission: "everyone" | "contacts" | "off";
    contentDisclosure: "original" | "repost" | "ai_assisted" | "ai_generated";
    sourceNote?: string;
    locationLabel?: string;
    campusPlace?: {
      id: string;
      canonicalName: string;
      campus: string;
      category: string;
    } | null;
  };
  media: {
    type: "text" | "image" | "video";
    placeholder: string;
    localAssetIds: string[];
    remote: ContentRemoteMedia[];
  };
  interactions: PostInteractionState;
  viewer: {
    owner: boolean;
    participant: boolean;
    canInteract: boolean;
  };
};

export type ServerFeedItem = {
  id: string;
  type: string;
  anonymous?: boolean;
  title: string;
  summary: string;
  body: string;
  tags: string[];
  status: string;
  publicationState?: "draft" | "scheduled" | "published" | "stopped";
  scheduledAt?: string | null;
  publishedAt?: string | null;
  commentPermission?: "everyone" | "contacts" | "off";
  contentDisclosure?: "original" | "repost" | "ai_assisted" | "ai_generated";
  sourceNote?: string;
  locationLabel?: string;
  campusPlaceId?: string | null;
  campusPlace?: {
    id: string;
    canonicalName: string;
    campus: string;
    category: string;
    enabled: boolean;
  } | null;
  coverMediaId?: string | null;
  auditStatus?: "pending" | "approved" | "rejected" | "hidden";
  featureData: Record<string, unknown>;
  createdAt: string;
  author: {
    id: string;
    handle: string;
    nickname: string;
    initials: string;
    avatarUrl: string | null;
    campusVerified: boolean;
    campusAccessStatus?: CampusAccessStatus;
    primaryBadge: (NameplateBadge & {
      category: string;
      motif: string;
      level: number;
    }) | null;
    gender: string;
    following: boolean;
    subjectType?: "user" | "organization";
    profileHref?: string;
    identityMark?: IdentityMarkViewModel | null;
    growthStage?: GrowthStage;
    membershipTier?: MembershipTier | null;
    communityRole?: CommunityRoleMarkViewModel | null;
    designations?: AccountDesignationType[];
  };
  coauthors?: Array<{
    accountId: string;
    name: string;
    profileHref: string;
  }>;
  circle: {
    id: string;
    slug: string;
    name: string;
    avatarMediaId?: string | null;
    avatarUrl?: string | null;
    lifecycleStatus?: "active" | "archived";
  } | null;
  media: ContentRemoteMedia[];
  stats: { likes: number; saves: number; comments: number };
  viewer: { liked: boolean; saved: boolean; owner: boolean };
  growthFeedback?: GrowthMutationFeedback;
};

export type FeedQuery = {
  mode: HomeFeedMode;
  filter: HomeContentFilter;
  limit?: number;
};

export type ContentFeedPage = {
  items: ContentViewModel[];
  nextCursor: string | null;
  sessionId: string | null;
};

export type CommunityCommandResult<T = unknown> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string };
