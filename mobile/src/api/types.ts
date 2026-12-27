import type { WorkflowApiItem } from "../../../lib/workflow-view-model";
﻿/**
 * Response types for the endpoints the app consumes.
 *
 * These mirror the server view-models, which are the single source of truth.
 * Only the fields the app renders are declared — the server may send more, and
 * declaring a subset keeps the surface honest without duplicating the whole
 * domain model.
 */

export type ContentKind =
  | "post"
  | "circle"
  | "buddy"
  | "market"
  | "game"
  | "treehole"
  | "topic";

export type CampusAccessStatus =
  | "unverified"
  | "pending"
  | "needs_changes"
  | "approved"
  | "rejected"
  | "revoked";

/**
 * 认证方式。与 Web lib/campus-capabilities 的 VerificationMethod 对齐；
 * App 端只读展示，未知方法回退为“历史人工资料审核”。
 */
export type VerificationMethod =
  | "campus_email"
  | "manual_document"
  | "school_sso"
  | "chsi_manual"
  | (string & {});

export type MediaRef = {
  id: string;
  publicUrl: string | null;
  width?: number | null;
  height?: number | null;
};

export type AuthorViewModel = {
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
  following: boolean;
  subjectType?: "user" | "organization";
  identityMark?: IdentityMark | null;
  primaryBadge?: { id: string; name: string; kind?: string; level?: number } | null;
  communityRole?: { role: "owner" | "admin"; label: string; scope: string } | null;
  /** 账号身份标识（平台官方/认证创作者/校园机构认证），来自 feed/profile 的 author。 */
  designations?: AccountDesignationType[];
};

export type IdentityMark = {
  type: "student" | "alumni" | "staff" | "organization" | "institution" | "campus_service";
  label: string;
  shortLabel: string;
  status: "verified" | "pending" | "unverified";
  subjectId: string;
  subjectType: "user" | "organization";
};

export type PostInteractionState = {
  liked: boolean;
  saved: boolean;
  likeCount: number;
  saveCount: number;
  commentCount: number;
};

/** One feed/post card, as returned by /api/feed and /api/posts/[id]. */
export type ContentViewModel = {
  contentId: string;
  /** Business lifecycle supplied by the server; absent status is not active. */
  status?: string;
  feedId: string;
  detailHref: string;
  commentHref: string;
  kind: ContentKind;
  featureType?: string;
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
  origin?: {
    kind: "daily" | "circle" | "organization" | "feature" | "anonymous";
    label: string;
    name: string;
    href?: string;
    tone: string;
    closed?: boolean;
  };
  author: AuthorViewModel;
  createdAt: string;
  createdAtIso?: string;
  tags: string[];
  visualTone: string;
  meta: string;
  summaryMeta?: string;
  bodyMedia?: MediaRef[];
  media?: MediaRef[];
  mediaCount?: number;
  interaction: PostInteractionState;
  commentPermission?: "everyone" | "contacts" | "off";
  /** Present on market/errand feature posts. */
  marketPricing?: { sale: string; original?: string } | null;
  /**
   * Raw structured fields for feature posts (W3). Mirrors the server's
   * `featureData` blob: market -> price/condition/location; buddy ->
   * time/location/headcount; errand -> category/location/deadline/reward;
   * lost -> lostType/location/time. Opaque record so UI reads its own fields.
   */
  featureData?: Record<string, unknown> | null;
  anonymous?: boolean;
  isOwn?: boolean;
  pinnedAt?: string | null;
  editingAllowed?: boolean;
  circleLifecycle?: { status: string; readOnly: boolean } | null;
};

export type Page<T> = {
  items: T[];
  nextCursor: string | null;
};

/** One row returned by /api/search, shared shape across post/user/circle tabs. */
export type SearchResult = {
  id: string;
  /** "post" | "circle" | "user" | "place" | "action" or a feature type. */
  type: string;
  title: string;
  subtitle: string;
  /** Relative web path, e.g. /posts/…, /circles/…, /profile/… */
  href: string;
  badge: string;
  sourceName?: string;
  avatarUrl?: string | null;
  identityStatus?: CampusAccessStatus;
  createdAt?: string;
};

export type SearchPage = Page<SearchResult>;

export type ReportTargetType =
  | "post"
  | "comment"
  | "user"
  | "message"
  | "circle"
  | "organization"
  | "transaction";

export type RegisterStartResult = {
  challengeId: string;
  email: string;
  deliveryStatus: string;
  campusDomainEligible?: boolean;
  /** Present only when the server runs in test-code mode (never in prod). */
  testCode?: string;
};

export type VerifyEmailResult = {
  verified: boolean;
  registrationReady?: boolean;
  campusEmailVerified?: boolean;
  campusVerified?: boolean;
  campusAccessStatus?: CampusAccessStatus;
  /** Proof token echoed to register/complete by the native client. */
  proofToken?: string;
};

export type RegisterCompleteResult = { userId: string; created: boolean };

export type PasswordResetResult = {
  accepted?: boolean;
  reset?: boolean;
  testCode?: string;
};

export type UnreadSummary = {
  total: number;
  chat: number;
  notifications: number;
  dm: number;
  group: number;
  notificationByCategory: {
    interactions: number;
    announcements: number;
    system: number;
  };
};

export type RelationshipItem = {
  userId: string;
  nickname: string;
  initials: string;
  handle?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  following: boolean;
  followsYou: boolean;
  canMessage?: boolean;
  relationship?: string;
};

export type RelationshipsPage = {
  type: "followers" | "following";
  ownerUserId: string;
  items: RelationshipItem[];
};

export type FeedPage = Page<ContentViewModel> & { sessionId?: string | null };

export type PostCommentViewModel = {
  id: string;
  postId: string;
  parentId: string | null;
  body: string;
  media?: MediaRef | null;
  createdAt: string;
  author: AuthorViewModel;
  likeCount: number;
  liked: boolean;
  replies?: PostCommentViewModel[];
  pending?: boolean;
  canDelete?: boolean;
  deleted?: boolean;
};

export type CircleMemberPreview = {
  userId: string;
  nickname: string;
  role: string;
  initials: string;
  joinedAt: string;
};

export type CircleMember = CircleMemberPreview & { avatarMediaId?: string | null };
export type CircleMemberPage = { items: CircleMember[]; nextCursor: string | null };
export type CirclePostPage = {
  items: ContentViewModel[];
  pinnedItems: ContentViewModel[];
  pinnedPostIds: string[];
  nextCursor: string | null;
};

export type CircleViewModel = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  category?: string | null;
  visibility: string;
  official: boolean;
  avatarUrl?: string | null;
  lifecycleStatus?: string | null;
  pinnedPostIds?: string[];
  members?: CircleMemberPreview[];
  relatedCircles?: CircleViewModel[];
  stats: { members: number; posts: number };
  viewer: { joined: boolean; role: string | null; owner: boolean };
  createdAt?: string;
};

export type NotificationTarget = { href: string; label: string } | null;

export type NotificationActorViewModel = AuthorViewModel & { followsYou: boolean };

/** Actual /api/notifications actor projection; it is not a native AuthorViewModel. */
export type ServerNotificationActor = {
  id: string;
  nickname: string;
  initials: string;
  avatarMediaId?: string | null;
  avatarUrl: string | null;
  campusAccessStatus: CampusAccessStatus;
  identityMark: IdentityMark | null;
  following: boolean;
  followsYou: boolean;
};

export type NotificationViewModel = {
  id: string;
  category: Exclude<import("../../../lib/message-center").MessageNotificationFilter, "all">;
  eventKey: string;
  entityType: string | null;
  entityId: string | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
  target: NotificationTarget;
  actor: NotificationActorViewModel | null;
  announcementStatus?: string;
  interaction?: unknown;
  coauthorInvitation?: unknown;
};

export type NotificationPage = {
  items: NotificationViewModel[];
  nextCursor: string | null;
  unreadTotal: number;
};

export type ServerNotificationPage = Omit<NotificationPage, "items"> & {
  items: Array<Omit<NotificationViewModel, "category" | "actor"> & { category: string; actor: ServerNotificationActor | null }>;
};

export type NotificationReadAck = { id?: string; all?: boolean; readAt: string };

export type ConversationViewModel = {
  id: string;
  type: import("../../../lib/message-center").ConversationViewModel["type"];
  title: string;
  avatarUrl: string | null;
  avatarMediaId?: string | null;
  initials: string;
  peerId: string | null;
  peerAccountId: string | null;
  peerAccountKind: string | null;
  accountConversation: boolean;
  actingAccountId: string | null;
  campusAccessStatus: CampusAccessStatus;
  latestMessage: {
    id: string;
    kind: string;
    body: string;
    senderId: string;
    createdAt: string;
  } | null;
  unread: number;
  pinned: boolean;
  muted: boolean;
  requestStatus: string;
  requestDirection: "outgoing" | "incoming" | "none";
  updatedAt?: string;
};

export type ConversationSettingsInput = { conversationId: string; pinned?: boolean; muted?: boolean; archived?: boolean };
export type ConversationSettingsAck = { conversationId: string; pinned: boolean; muted: boolean; archivedAt: string | null };
export type ConversationRequestAck = { id: string; requestStatus: "accepted" | "rejected" };

export type MessageViewModel = {
  id: string;
  conversationId: string;
  senderId: string;
  kind: string;
  body: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  recalledAt?: string | null;
  replyToMessageId?: string | null;
  /** 乐观气泡发送失败标记：保留气泡供重发，而不是丢消息。 */
  failed?: boolean;
  reactions?: Array<{ emoji: string; count: number; reacted: boolean }>;
  /** Images attached to the message (messageMedia->mediaAssets). `url` maps to backend publicUrl. */
  media?: Array<{
    id: string;
    url: string;
    type: string;
    width?: number;
    height?: number;
  }>;
};

export type MessagePage = {
  items: MessageViewModel[];
  /** Cursor for the page of *older* messages (server `?before=`). */
  olderCursor: string | null;
  peerReadMessageId?: string | null;
  peerTyping?: boolean;
};

export type BlockedUser = {
  userId: string;
  nickname: string;
  initials: string;
};

export type DmPermission = "everyone" | "following" | "sameCircle" | "none";
export type ProfileVisibility = "public" | "followers" | "private";
export type FollowPermission = "everyone" | "sameCircle" | "none";

export type PrivacyPreferences = {
  showCircles: boolean;
  showPosts: boolean;
  showLikes: boolean;
  showBadges: boolean;
  showCollege: boolean;
  showYear: boolean;
  showMajor: boolean;
  dmPermission: DmPermission;
  profileVisibility: ProfileVisibility;
  followPermission: FollowPermission;
  followingListVisibility: ProfileVisibility;
  followerListVisibility: ProfileVisibility;
};

export type UserPreferences = {
  theme?: string;
  feedLayout?: "comfortable" | "compact";
  privacy?: Partial<PrivacyPreferences>;
  mutedSources?: string[];
  mutedTypes?: string[];
};

/** 后台「社区运营 → 特殊账号」授予的身份标识，与 Web 端标签保持一致。 */
export type AccountDesignationType =
  | "platform_official"
  | "verified_creator"
  | "campus_institution";

export type ProfileViewModel = {
  id: string;
  nickname: string;
  /** 平台官方 / 认证创作者 / 校园机构认证（来自 account_designations）。 */
  designations?: AccountDesignationType[];
  /** 账号已注销：主页改为墓碑提示，不再展示资料。 */
  accountDeleted?: boolean;
  initials: string;
  handle?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  campusAccessStatus: CampusAccessStatus;
  identityMark?: IdentityMark | null;
  stats?: {
    posts?: number;
    followers?: number;
    following?: number;
    likesReceived?: number;
  };
  viewer?: {
    isSelf: boolean;
    following: boolean;
    blocked: boolean;
    canMessage: boolean;
  };
  communityRole?: { role: "owner" | "admin"; label: string; scope: string } | null;
  createdAt?: string;

  // Editable extended profile fields (returned by GET /api/me/profile).
  college?: string | null;
  year?: string | null;
  major?: string | null;
  studyStage?: StudyStage;
  gender?: ProfileGender;
  birthDate?: string | null;
  hometown?: string | null;
  currentRegion?: string | null;
  campusLocation?: string | null;
  mbti?: string | null;
  interests?: string[];
  languages?: string[];
  canHelp?: string[];
  currentStatus?: string | null;
  socialGoal?: string | null;
}

export type StudyStage = "undergraduate" | "graduate" | "other" | "unspecified";
export type ProfileGender = "male" | "female" | "other" | "unspecified";

/** PATCH /api/me/profile body (web parity). */
export type ProfileUpdatePayload = {
  handle?: string;
  nickname?: string;
  bio?: string | null;
  college?: string;
  year?: string;
  major?: string | null;
  studyStage?: StudyStage;
  gender?: ProfileGender;
  birthDate?: string | null;
  hometown?: string | null;
  currentRegion?: string | null;
  campusLocation?: string | null;
  mbti?: string | null;
  interests?: string[];
  languages?: string[];
  canHelp?: string[];
  currentStatus?: string | null;
  socialGoal?: string | null;
  avatarMediaId?: string | null;
  coverMediaId?: string | null;
};;

/** Session bootstrap payload, shared by web and app session probes. */
export type SessionViewModel =
  | { authenticated: false }
  | {
      authenticated: true;
      user: {
        id: string;
        email: string;
        handle: string;
        emailVerified: boolean;
        campusAccessStatus: CampusAccessStatus;
      };
      capabilities: Record<string, boolean>;
      profile: {
        nickname: string;
        initials: string;
        avatarUrl?: string | null;
        avatarMediaId?: string | null;
        bio?: string | null;
      };
    };

export type MobileLoginResult = {
  userId: string;
  token: string;
  expiresAt: string;
};

/** Presigned upload handshake returned by /api/media/upload-url. */
export type MediaUploadTicket = {
  key: string;
  uploadUrl: string;
  publicUrl?: string | null;
  mediaId?: string;
  headers?: Record<string, string>;
  expiresAt?: string;
};

/* ------------------------------------------------------------------ Growth */

/** One badge definition plus the viewer's live progress toward it. */
export type BadgeView = {
  definition: {
    id: string;
    name: string;
    category: string;
    kind: string;
    group: string;
    icon?: string | null;
    description?: string | null;
    publicDescription?: string | null;
    criteriaText?: string | null;
    rarity?: string | null;
    actionKind?: string | null;
    unit?: string | null;
    tiers?: Array<{ level: number; threshold: number; label: string }>;
  };
  progress: number;
  level: number;
  earned: boolean;
  lifecycle: string;
  percent: number;
  slot?: number | null;
  nextTier?: { level: number; threshold: number; label: string } | null;
  benefits?: Array<{ label: string; description?: string }>;
  revokedReason?: string;
  unlockedAt?: Array<{ level: number; at: string }>;
};

export type BadgesResponse = {
  items: BadgeView[];
  /** Server showcase slots (1 = primary badge). Raw rows: { slot, badgeId }. */
  showcase?: Array<{ slot: number; badgeId: string }>;
  growth?: GrowthSummary;
};

export type GrowthSummary = {
  score: number;
  stage: string;
  nextStage?: string | null;
  nextThreshold?: number | null;
  remaining?: number | null;
  updatedAt?: string;
};

export type GrowthEvent = {
  id: string;
  type: string;
  points: number;
  description: string;
  sourceType?: string;
  occurredAt: string;
};

export type GrowthResponse = {
  summary: GrowthSummary;
  events: GrowthEvent[];
};

/** GET /api/app/runtime — platform-wide mode broadcast to native clients (F17). */
export type PlatformRuntimeState = {
  mode: "normal" | "read_only" | "maintenance";
  statusLabel: string;
  announcement: string | null;
  expectedRecoveryAt: string | null;
  updatedAt: string;
  affectedFeatures: string[];
  registrationOpen: boolean;
};

/* --------------------------------------------------------- Public badges */

/** One public badge on another user's profile badge cabinet. */
export type PublicBadgeView = {
  definition: {
    id: string;
    name: string;
    category: string;
    kind: string;
    group?: string;
    icon?: string | null;
    description?: string | null;
    publicDescription?: string | null;
  };
  level: number;
  slot?: number | null;
  primary?: boolean;
  awardedAt?: string | null;
};

export type PublicBadgesResponse = {
  profile?: { userId?: string; nickname?: string };
  items: PublicBadgeView[];
};

/** Showcase cabinet layout: 3 slots, slot 1 is the primary badge. */
export type ShowcaseSlotInput = { slot: 1 | 2 | 3; badgeId: string | null };

/** GET /api/me/management — gates the management entry. */
export type ManagementContextViewModel = {
  hasManagementAccess: boolean;
  primaryRoleLabel: string | null;
  scopes: Array<{ scopeKey?: string; roleLabel?: string }>;
};

/* ---------------------------------------------------------------- Missions */

export type MissionView = {
  code: string;
  title: string;
  description: string;
  cadence: string;
  periodKey?: string;
  progress: number;
  target: number;
  percent: number;
  status: "active" | "completed" | "locked" | string;
  completedAt?: string | null;
  reward?: { key?: string; label?: string; granted?: boolean };
};

export type MissionsResponse = { items: MissionView[] };

/* ----------------------------------------------------------- Collaboration */

export type CollabTaskView = WorkflowApiItem;

export type TasksResponse = { items: CollabTaskView[] };

/* --------------------------------------------------------------- Analytics */

export type CreatorAnalytics = {
  membershipTier?: string;
  totals: { impressions: number; opens: number; comments: number; likes: number; saves: number };
  items: Array<{
    postId: string;
    title: string;
    publicationState?: string;
    auditStatus?: string;
    publishedAt?: string;
    impressions: number;
    opens: number;
    comments: number;
    likes: number;
    saves: number;
  }>;
};

/* ----------------------------------------------------------------- Drafts */

export type DraftView = {
  id: string;
  title?: string | null;
  body?: string | null;
  type?: string | null;
  updatedAt?: string;
  createdAt?: string;
};

/* ----------------------------------------------------------- Verification */

export type VerificationRequest = {
  id: string;
  type: string;
  method?: VerificationMethod | null;
  campusEmail?: string | null;
  institution?: string | null;
  college?: string | null;
  major?: string | null;
  year?: string | null;
  stage?: string | null;
  status: "draft" | "pending" | "approved" | "needs_changes" | "rejected" | "revoked" | string;
  reviewNote?: string;
  submittedAt?: string | null;
  verifiedAt?: string | null;
  expiresAt?: string | null;
};

/**
 * POST /api/verifications/chsi 提交契约（对齐 Web app/api/verifications/chsi/route.ts）。
 * duplicateReview / idempotent / resubmitted 三种分支驱动结果文案。
 */
export type ChsiSubmitResult = {
  id: string;
  status: string;
  duplicateReview: boolean;
  idempotent: boolean;
  resubmitted?: boolean;
};

/* ---------------------------------------------------------- Announcements */

export type AnnouncementView = {
  id: string;
  key?: string;
  kind: string;
  title: string;
  body?: string | null;
  cta?: { label?: string; path?: string } | null;
  placements?: string[];
  dismissible?: boolean;
  publishedAt?: string;
};

export type AnnouncementsResponse = { items: AnnouncementView[] };
