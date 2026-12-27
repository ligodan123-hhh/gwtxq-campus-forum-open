import {
  PROFILE_STORAGE_KEY,
  circles,
  conversations,
  getAllUsers,
  getCurrentUserId,
  resolveUserProfile,
  homeFeed,
  postDetails,
  postToFeedItem,
  posts,
  profiles,
  type Circle,
  type CircleFeatureType,
  type AuditStatus,
  type DmPermission,
  type HomeFeedItem,
  type PrivacySettings,
  type Profile,
  type ProfileVisibility,
} from "@/lib/mock-data";
import {
  buddyMatches,
  errandTasks,
  lostFoundEntries,
  marketGoods,
  skillServices,
} from "@/lib/mock-function-circles";
import { DEFAULT_THEME, THEME_STORAGE_KEY, isThemeKey, type ThemeKey } from "@/lib/themes";
import { getFeaturePostDetailHref, getPostDetailHref } from "@/lib/post-routes";
import type { FeedLayout } from "@/components/feed-card";
import type { MediaAsset } from "@/lib/media-types";
import type { UserActivitySummary, UserBadge } from "@/lib/badges";
import type {
  CapabilityEntitlement,
  CircleContributionEvent,
  CircleOwnershipInvitation,
} from "@/lib/circle-governance";
import type { MessageKind, MessageTaskCardViewModel, MessageContentCardViewModel } from "@/lib/message-center";
import type {
  WorkflowStage,
  WorkflowStatus,
  WorkflowType,
} from "@/lib/workflow-state-machine";
import {
  createEmptyPrivateProfile,
  EMPTY_CAMPUS_ADDRESS,
  EMPTY_PRIVATE_ADDRESS,
  EMPTY_SOCIAL_ACCOUNTS,
  type PrivateProfileDetails,
} from "@/lib/profile";

export const MOCK_STORE_STORAGE_KEY = "gdufs-mock-store-v1";
export const MOCK_STORE_BACKUP_KEY = "gdufs-mock-store-v1-migration-backup";
export const JOINED_CIRCLES_STORAGE_KEY = "gdufs-joined-circles-v1";
export const LAYOUT_STORAGE_KEY = "gdufs-feed-layout";
export const MOCK_STORE_SCHEMA_VERSION = 10;

export type MockNotificationCategory =
  | "likes"
  | "comments"
  | "follows"
  | "announcements"
  | "system";
export type MockChatTab = "dm" | "group";

export type MockNotification = {
  id: string;
  recipientId?: string;
  eventKey?: string;
  category: MockNotificationCategory;
  subtype?: "like" | "save" | "comment" | "reply" | "follow" | "system";
  actorId?: string;
  actorName: string;
  actorInitials: string;
  action: string;
  postId?: string;
  postTitle?: string;
  commentId?: string;
  commentText?: string;
  targetHref?: string;
  replyText?: string;
  replyTime?: string;
  time: string;
  read: boolean;
};

export type MockMessage = {
  id: string;
  kind?: MessageKind;
  from?: "me" | "them";
  senderId?: string;
  text: string;
  time: string;
  createdAtIso?: string;
  mediaAssetIds?: string[];
  replyToMessageId?: string;
  taskCard?: MessageTaskCardViewModel;
  contentCard?: MessageContentCardViewModel;
  status?: "sending" | "sent" | "failed";
};

export type MockConversation = {
  id: string;
  tab: MockChatTab;
  targetId: string;
  name: string;
  initials: string;
  lastMessage: string;
  lastTime: string;
  unread: number;
  meta: string;
  status: string;
  messages: MockMessage[];
  participantIds?: string[];
  blocked?: boolean;
  pinned?: boolean;
  muted?: boolean;
  avatarMediaId?: string | null;
  avatarUrl?: string | null;
  closedAt?: string | null;
};

export type MockUserRemark = {
  remarkName: string;
  originalName: string;
  currentName: string;
  updatedAt: string;
  pinned?: boolean;
};

export type MockUserComment = {
  id: string;
  postId: string;
  postTitle: string;
  authorId: string;
  authorName: string;
  authorInitials: string;
  createdAt: string;
  createdAtIso?: string;
  text: string;
  parentId?: string;
  replyToUserId?: string;
  replyToName?: string;
  localOnly?: boolean;
  mediaAssetIds?: string[];
};

export type MockPostEdit = {
  title: string;
  excerpt: string;
  content?: string;
  tags?: string[];
  status?: string;
  publicationState?: HomeFeedItem["publicationState"];
  scheduledAt?: string | null;
  publishedAt?: string | null;
  mediaAssetIds?: string[];
  functionData?: MockFunctionPost["functionData"];
};

export type MockDraftType =
  | "daily"
  | "circle"
  | "market"
  | "errand"
  | "skills"
  | "buddy"
  | "lost"
  | "treehole";

export type MockDraftRecord = {
  id: string;
  type: MockDraftType;
  circleSlug?: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  savedAt: string;
};

export type MockReportStatus = "已收到" | "处理中" | "已处理";

export type MockReportTargetType =
  | "post"
  | "comment"
  | "user"
  | "message"
  | "market"
  | "errand"
  | "skills"
  | "buddy"
  | "lost"
  | "treehole";

export type MockReportRecord = {
  id: string;
  targetType: MockReportTargetType;
  targetId?: string;
  targetTitle: string;
  reason: string;
  detail?: string;
  status: MockReportStatus;
  createdAt: string;
  handlingNote?: string;
};

export type MockFunctionPost = HomeFeedItem & {
  featureType: CircleFeatureType;
  sourceSlug: string;
  sourceType: "feature";
  functionData: Record<string, string | number | boolean | string[] | undefined>;
  moderationStatus?: "published" | "removed" | "flagged";
};

export type ExpirableStatus =
  | "active"
  | "已预定"
  | "已售出"
  | "已下架"
  | "待接单"
  | "进行中"
  | "待确认"
  | "已完成"
  | "已取消"
  | "已过期"
  | "寻找中"
  | "待认领"
  | "认领中"
  | "已找回"
  | "已认领"
  | "已归还"
  | "已关闭"
  | "暂停接单";

export type MarketPostStatus = "active" | "已预定" | "已售出" | "已下架" | "已关闭" | "已过期";
export type ErrandPostStatus = "待接单" | "进行中" | "待确认" | "已完成" | "已取消" | "已过期";
export type LostFoundPostStatus = "寻找中" | "待认领" | "认领中" | "已找回" | "已归还" | "已关闭" | "已过期";

export type MockFunctionInteractions = {
  acceptedErrandIds: string[];
  reservedSkillIds: string[];
  joinedBuddyIds: string[];
  buddyStatusById: Record<string, ExpirableStatus>;
  clueLostIds: string[];
  resolvedLostIds: string[];
  huggedTreeholeIds: string[];
  errandStatusById: Record<string, ExpirableStatus>;
  lostFoundStatusById: Record<string, ExpirableStatus>;
  marketStatusById: Record<string, ExpirableStatus>;
};

export type PendingTransaction = {
  id?: string;
  productId: string;
  sellerId: string;
  buyerId: string;
  price: string;
  createdAt: string;
  status: "requested" | "reserved" | "seller_confirmed" | "pending" | "completed" | "cancelled";
  updatedAt?: string;
};

export type MarketReview = {
  productId: string;
  reviewerId: string;
  rating: number;
  comment?: string;
  createdAt: string;
};

export type ErrandAssignment = {
  id: string;
  taskId: string;
  publisherId: string;
  runnerId: string;
  status: "in_progress" | "awaiting_confirmation" | "completed" | "cancelled";
  createdAt: string;
  updatedAt: string;
};

export type LostFoundCase = {
  id: string;
  postId: string;
  kind: "clue" | "claim";
  publisherId: string;
  participantId: string;
  message: string;
  status: "submitted" | "accepted" | "handoff_pending" | "completed" | "rejected" | "cancelled";
  thankMessage?: string;
  auditStatus: AuditStatus;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowReview = {
  id: string;
  featureType: "market" | "errand" | "skills";
  postId: string;
  reviewerId: string;
  revieweeId: string;
  rating: number;
  comment?: string;
  auditStatus: AuditStatus;
  createdAt: string;
};

export type MockWorkflowRecord = {
  id: string;
  entityType: WorkflowType;
  entityId: string;
  ownerId: string;
  participantId: string;
  status: WorkflowStatus;
  stage: WorkflowStage;
  conversationId?: string;
  version: number;
  payload: {
    preferredTime?: string;
    note?: string;
  };
  cancelReason?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export type MockWorkflowEvent = {
  id: string;
  workflowId: string;
  actorId: string;
  action: string;
  fromStage?: WorkflowStage;
  toStage: WorkflowStage;
  reason?: string;
  createdAt: string;
};

export type UserMarketStats = {
  marketPublished: number;
  marketSold: number;
  marketBought: number;
  marketRating: number;
  marketReviewCount: number;
};

export type FeedPreferences = {
  mutedSourceSlugs: string[];
  mutedContentTypes: string[];
};

export type MockCircleSettings = {
  ownerId?: string;
  ownerName?: string;
  name?: string;
  description?: string;
  coverNote?: string;
  customNotice?: string;
  rules?: string;
  announcement?: string;
  tags?: string[];
  category?: Circle["category"];
  access?: Circle["access"];
  visibility?: Circle["visibility"];
  password?: string;
  adminIds?: string[];
  memberIds?: string[];
  joinRequests?: string[];
  muted?: boolean;
  hidden?: boolean;
  mutedMemberIds?: string[];
  pinnedPostIds?: string[];
  activeToday?: number;
  heatBoost?: number;
  lifecycleStatus?: "active" | "archived";
  archivedAt?: string;
  archiveReason?: string;
};

export type MockStoreState = {
  schemaVersion: number;
  viewerStateByUser: Record<string, MockViewerState>;
  profile: Profile;
  privateProfile: PrivateProfileDetails;
  mediaAssets: Record<string, MediaAsset>;
  userBadges: UserBadge[];
  activityByUser: Record<string, UserActivitySummary>;
  myPosts: HomeFeedItem[];
  functionPosts: MockFunctionPost[];
  functionInteractions: MockFunctionInteractions;
  drafts: MockDraftRecord[];
  reportRecords: MockReportRecord[];
  postEdits: Record<string, MockPostEdit>;
  deletedPostIds: string[];
  myComments: MockUserComment[];
  deletedCommentIds: string[];
  likedPostIds: string[];
  savedPostIds: string[];
  joinedCircleSlugs: string[];
  createdCircles: Circle[];
  circleSettings: Record<string, MockCircleSettings>;
  circleCheckIns: Record<string, string>;
  circleContributionEvents: CircleContributionEvent[];
  circleOwnershipInvitations: CircleOwnershipInvitation[];
  capabilityEntitlements: CapabilityEntitlement[];
  removedCirclePostIds: Record<string, string[]>;
  followingIds: string[];
  followers: string[];
  blockedUserIds: string[];
  feedPreferences: FeedPreferences;
  mutedNotificationCategories: MockNotificationCategory[];
  userRemarks: Record<string, MockUserRemark>;
  notifications: MockNotification[];
  conversations: MockConversation[];
  layout: FeedLayout;
  theme: ThemeKey;
  pendingTransactions: PendingTransaction[];
  marketReviews: MarketReview[];
  errandAssignments: ErrandAssignment[];
  lostFoundCases: LostFoundCase[];
  workflowReviews: WorkflowReview[];
  workflows: MockWorkflowRecord[];
  workflowEvents: MockWorkflowEvent[];
  userMarketStats: UserMarketStats;
};

/** Public entities shared by every mock viewer. Ownership stays on each entity. */
export type GlobalEntityState = Pick<
  MockStoreState,
  | "myPosts"
  | "functionPosts"
  | "myComments"
  | "createdCircles"
  | "circleContributionEvents"
  | "circleOwnershipInvitations"
  | "capabilityEntitlements"
  | "notifications"
  | "pendingTransactions"
  | "errandAssignments"
  | "lostFoundCases"
  | "workflows"
  | "workflowEvents"
>;

export type MockViewerState = {
  profile: Profile;
  privateProfile: PrivateProfileDetails;
  functionInteractions: Pick<
    MockFunctionInteractions,
    "acceptedErrandIds" | "reservedSkillIds" | "joinedBuddyIds" | "clueLostIds" | "resolvedLostIds" | "huggedTreeholeIds"
  >;
  drafts: MockDraftRecord[];
  reportRecords: MockReportRecord[];
  likedPostIds: string[];
  savedPostIds: string[];
  joinedCircleSlugs: string[];
  circleCheckIns: Record<string, string>;
  followingIds: string[];
  followers: string[];
  blockedUserIds: string[];
  feedPreferences: FeedPreferences;
  mutedNotificationCategories: MockNotificationCategory[];
  userRemarks: Record<string, MockUserRemark>;
  conversations: MockConversation[];
  layout: FeedLayout;
  theme: ThemeKey;
  userMarketStats: UserMarketStats;
};

/** Viewer-private state. A newly registered account receives an empty slice. */
export type ViewerState = MockViewerState;

export type PublishDraftInput = {
  title: string;
  body: string;
  source: string;
  tags: string[];
  sourceSlug?: string;
  sourceType?: HomeFeedItem["sourceType"];
  featureType?: CircleFeatureType;
  summaryMeta?: string;
  anonymous?: boolean;
  kind?: HomeFeedItem["kind"];
  visualTone?: HomeFeedItem["visualTone"];
  mediaType?: HomeFeedItem["mediaType"];
  mediaPlaceholder?: string;
  meta?: string;
  createdAtIso?: string;
  expiresAt?: string;
  status?: ExpirableStatus;
  mediaAssets?: MediaAsset[];
  hasExplicitTitle?: boolean;
  presentation?: HomeFeedItem["presentation"];
  limitedAuthor?: boolean;
  publicationState?: HomeFeedItem["publicationState"];
  scheduledAt?: string | null;
  visibility?: HomeFeedItem["visibility"];
  commentPermission?: HomeFeedItem["commentPermission"];
  contentDisclosure?: HomeFeedItem["contentDisclosure"];
  sourceNote?: string;
  locationLabel?: string;
  coauthorIds?: string[];
};

export type PublishFunctionInput = PublishDraftInput & {
  featureType: CircleFeatureType;
  sourceSlug: string;
  functionData: MockFunctionPost["functionData"];
};

export type CreateCircleInput = {
  name: string;
  category: Circle["category"];
  description: string;
  tags: string[];
  access: "public";
  rules: string;
};

export function isFeedLayout(value: string | null): value is FeedLayout {
  return value === "comfortable" || value === "compact" || value === "list";
}

function uniqueStrings(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function mergeMockConversationMessages(
  conversations: MockConversation[],
) {
  const seen = new Set<string>();
  return conversations.flatMap((conversation) =>
    conversation.messages.filter((message) => {
      if (seen.has(message.id)) return false;
      seen.add(message.id);
      return true;
    }),
  );
}

export function normalizeMockConversations(
  conversations: MockConversation[],
) {
  const byTarget = new Map<string, MockConversation[]>();
  for (const conversation of conversations) {
    if (conversation.tab !== "dm" || !conversation.targetId) continue;
    const items = byTarget.get(conversation.targetId) ?? [];
    items.push(conversation);
    byTarget.set(conversation.targetId, items);
  }

  const emittedTargets = new Set<string>();
  return conversations.flatMap((conversation) => {
    if (conversation.tab !== "dm" || !conversation.targetId) {
      return [conversation];
    }
    if (emittedTargets.has(conversation.targetId)) return [];
    emittedTargets.add(conversation.targetId);

    const duplicates = byTarget.get(conversation.targetId) ?? [conversation];
    if (duplicates.length === 1) return [conversation];
    const messages = mergeMockConversationMessages(duplicates);
    const firstWithMessage =
      duplicates.find((item) => item.lastMessage.trim()) ?? conversation;
    return [{
      ...conversation,
      lastMessage: firstWithMessage.lastMessage,
      lastTime: firstWithMessage.lastTime,
      unread: duplicates.reduce(
        (total, item) => total + Math.max(0, item.unread || 0),
        0,
      ),
      messages,
      participantIds: uniqueStrings(
        duplicates.flatMap((item) => item.participantIds ?? []),
      ),
      blocked: duplicates.some((item) => item.blocked),
      pinned: duplicates.some((item) => item.pinned),
      muted: duplicates.some((item) => item.muted),
    }];
  });
}

function uniqueCircles(values: Circle[]) {
  return values.filter(
    (circle, index, list) => list.findIndex((candidate) => candidate.slug === circle.slug) === index,
  );
}

function getProfile(profileId: string) {
  return profiles.find((profile) => profile.id === profileId)
    ?? getAllUsers().find((user) => user.id === profileId)?.profile;
}

function buildInitialConversations(): MockConversation[] {
  const dmItems: MockConversation[] = conversations.map((conversation, index) => ({
    id: conversation.id,
    tab: "dm",
    targetId: conversation.personId,
    name: conversation.name,
    initials: conversation.initials,
    lastMessage: conversation.lastMessage,
    lastTime: conversation.lastTime,
    unread: conversation.unread,
    meta: index === 0 ? "赞了你的摄影作品" : "回复了你：构图太棒了！求带拍！",
    status: index === 0 ? "10 分钟前" : "2 小时前",
    messages: conversation.messages.map((message) => ({
      id: message.id,
      from: message.from,
      senderId: message.from === "me" ? getCurrentUserId() : conversation.personId,
      text: message.text,
      time: message.time,
    })),
    participantIds: [getCurrentUserId(), conversation.personId],
  }));

  const groupItems: MockConversation[] = circles.slice(0, 4).map((circle, index) => ({
    id: `group-${circle.slug}`,
    tab: "group",
    targetId: circle.slug,
    name: circle.name,
    initials: circle.shortName.slice(0, 1),
    avatarMediaId: circle.avatarMediaId ?? null,
    avatarUrl: circle.avatarUrl ?? null,
    lastMessage:
      index === 0
        ? "今晚校园同学圈有人发起今日话题。"
        : `${circle.name} 有新的圈内讨论。`,
    lastTime: index === 0 ? "12:20" : "今天",
    unread: index === 0 ? 3 : 0,
    meta: `来自 ${circle.name}`,
    status: index === 0 ? "热聊中" : "今日有新动态",
    participantIds: uniqueStrings([getCurrentUserId(), ...(circle.memberIds ?? [])]),
    messages: [
      {
        id: `group-${circle.slug}-1`,
        from: "them",
        text: `欢迎来到 ${circle.name}，这里暂时只是前端群聊原型。`,
        time: "今天",
      },
      {
        id: `group-${circle.slug}-2`,
        from: "me",
        text: "收到，后续再接入真实聊天室能力。",
        time: "刚刚",
      },
    ],
  }));

  return [...dmItems, ...groupItems];
}

function buildInitialComments(): MockUserComment[] {
  return postDetails.flatMap((post) =>
    post.comments
      .map((comment) => ({
        ...comment,
        postId: post.id,
        postTitle: post.title,
      })),
  );
}

function buildInitialNotifications(recipientId = getCurrentUserId()): MockNotification[] {
  const notifications: MockNotification[] = [
    {
      id: "notice-like-1",
      category: "likes",
      actorId: "u-chen",
      actorName: "陈同学",
      actorInitials: "陈",
      subtype: "like",
      action: "赞了你的动态",
      postId: "3",
      postTitle: "白云山校区早八前的咖啡路线，哪家不用等太久？",
      time: "10 分钟前",
      read: false,
    },
    {
      id: "notice-save-1",
      category: "likes",
      actorId: "u-wu",
      actorName: "吴同学",
      actorInitials: "吴",
      subtype: "save",
      action: "收藏了你的复习计划",
      postId: "5",
      postTitle: "期末复习计划表：把四门课拆到每天",
      time: "今天",
      read: false,
    },
    {
      id: "notice-comment-1",
      category: "comments",
      actorId: "u-chen",
      actorName: "陈同学",
      actorInitials: "陈",
      subtype: "comment",
      action: "评论了你",
      postId: "3",
      postTitle: "白云山校区早八前的咖啡路线，哪家不用等太久？",
      commentText: "教学楼附近那家如果 7:50 前到，一般不用等太久。",
      time: "2 小时前",
      read: false,
    },
    {
      id: "notice-follow-1",
      category: "follows",
      actorId: "u-wu",
      actorName: "吴同学",
      actorInitials: "吴",
      subtype: "follow",
      action: "关注了你",
      time: "昨天",
      read: true,
    },
    {
      id: "notice-system-2",
      category: "system",
      subtype: "system",
      actorName: "圈子动态",
      actorInitials: "圈",
      action: "你加入的图书馆自习圈发布了新公告。",
      time: "今天",
      read: true,
    },
  ];

  return notifications.map((notification) => ({
    ...notification,
    recipientId,
    eventKey:
      notification.subtype && notification.actorId
        ? `${notification.subtype}:${notification.actorId}:${recipientId}:${notification.postId ?? "account"}`
        : `seed:${notification.id}`,
  }));
}

function notificationFallbackKey(notification: MockNotification, recipientId: string) {
  if (notification.eventKey) return notification.eventKey;
  if (notification.subtype && notification.actorId) {
    return `${notification.subtype}:${notification.actorId}:${recipientId}:${notification.postId ?? "account"}`;
  }
  return `notification:${notification.id}`;
}

function normalizeNotifications(notifications: MockNotification[], fallbackRecipientId: string) {
  const seen = new Set<string>();

  return notifications.reduce<MockNotification[]>((items, notification) => {
    const recipientId = notification.recipientId || fallbackRecipientId;
    const eventKey = notificationFallbackKey(notification, recipientId);
    if (seen.has(eventKey)) return items;
    seen.add(eventKey);
    items.push({ ...notification, recipientId, eventKey });
    return items;
  }, []);
}

function buildInitialMyPosts(viewerId = getCurrentUserId()) {
  const ownPostItems = posts
    .filter((post) => post.authorId === viewerId)
    .map((post) => postToFeedItem(post));
  const extraItems = homeFeed.filter(
    (item) =>
      item.authorId === viewerId &&
      !ownPostItems.some((postItem) => postItem.detailId === item.detailId),
  );

  return [...ownPostItems, ...extraItems];
}

export const DEFAULT_USER_IDS = ["u-lin", "u-chen", "u-wu", "u-wang", "u-li"];

export function createMockViewerState(profile: Profile): MockViewerState {
  const seeded = profile.id === "u-lin";
  const socialGraph: Record<string, { followingIds: string[]; followers: string[] }> = {
    "u-lin": { followingIds: ["u-chen"], followers: ["u-chen", "u-wu"] },
    "u-chen": { followingIds: ["u-lin", "u-wu"], followers: ["u-lin"] },
    "u-wu": { followingIds: ["u-lin"], followers: ["u-chen"] },
    "u-wang": { followingIds: ["u-li"], followers: [] },
    "u-li": { followingIds: [], followers: ["u-wang"] },
  };
  const relationships = socialGraph[profile.id] ?? { followingIds: [], followers: [] };
  return {
    profile,
    privateProfile: createEmptyPrivateProfile(),
    functionInteractions: {
      acceptedErrandIds: [],
      reservedSkillIds: [],
      joinedBuddyIds: [],
      clueLostIds: [],
      resolvedLostIds: [],
      huggedTreeholeIds: [],
    },
    drafts: [],
    reportRecords: [],
    likedPostIds: seeded ? ["1", "2", "3"] : [],
    savedPostIds: seeded ? ["1", "8", "9"] : [],
    joinedCircleSlugs: profile.joinedCircleSlugs,
    circleCheckIns: {},
    followingIds: relationships.followingIds,
    followers: relationships.followers,
    blockedUserIds: [],
    feedPreferences: {
      mutedSourceSlugs: [],
      mutedContentTypes: [],
    },
    mutedNotificationCategories: [],
    userRemarks: {},
    conversations: seeded ? buildInitialConversations() : [],
    layout: "comfortable",
    theme: DEFAULT_THEME,
    userMarketStats: {
      marketPublished: 0,
      marketSold: 0,
      marketBought: 0,
      marketRating: 0,
      marketReviewCount: 0,
    },
  };
}

function captureViewerState(state: MockStoreState): MockViewerState {
  return {
    profile: state.profile,
    privateProfile: state.privateProfile,
    functionInteractions: {
      acceptedErrandIds: state.functionInteractions.acceptedErrandIds,
      reservedSkillIds: state.functionInteractions.reservedSkillIds,
      joinedBuddyIds: state.functionInteractions.joinedBuddyIds,
      clueLostIds: state.functionInteractions.clueLostIds,
      resolvedLostIds: state.functionInteractions.resolvedLostIds,
      huggedTreeholeIds: state.functionInteractions.huggedTreeholeIds,
    },
    drafts: state.drafts,
    reportRecords: state.reportRecords,
    likedPostIds: state.likedPostIds,
    savedPostIds: state.savedPostIds,
    joinedCircleSlugs: state.joinedCircleSlugs,
    circleCheckIns: state.circleCheckIns,
    followingIds: state.followingIds,
    followers: state.followers,
    blockedUserIds: state.blockedUserIds,
    feedPreferences: state.feedPreferences,
    mutedNotificationCategories: state.mutedNotificationCategories,
    userRemarks: state.userRemarks,
    conversations: normalizeMockConversations(state.conversations),
    layout: state.layout,
    theme: state.theme,
    userMarketStats: state.userMarketStats,
  };
}

function applyViewerState(state: MockStoreState, viewer: MockViewerState): MockStoreState {
  return {
    ...state,
    profile: viewer.profile,
    privateProfile: viewer.privateProfile,
    functionInteractions: {
      ...state.functionInteractions,
      ...viewer.functionInteractions,
    },
    drafts: viewer.drafts,
    reportRecords: viewer.reportRecords,
    likedPostIds: viewer.likedPostIds,
    savedPostIds: viewer.savedPostIds,
    joinedCircleSlugs: viewer.joinedCircleSlugs,
    circleCheckIns: viewer.circleCheckIns,
    followingIds: viewer.followingIds,
    followers: viewer.followers,
    blockedUserIds: viewer.blockedUserIds,
    feedPreferences: viewer.feedPreferences,
    mutedNotificationCategories: viewer.mutedNotificationCategories,
    userRemarks: viewer.userRemarks,
    conversations: normalizeMockConversations(viewer.conversations),
    layout: viewer.layout,
    theme: viewer.theme,
    userMarketStats: viewer.userMarketStats,
  };
}

export function createInitialMockStore(): MockStoreState {
  const currentId = getCurrentUserId();
  const activeProfile = resolveUserProfile(currentId);
  const isDefaultUser = DEFAULT_USER_IDS.includes(currentId);
  const viewer = createMockViewerState(activeProfile);
  const seededViewers = Object.fromEntries(profiles.map((profile) => [profile.id, createMockViewerState(profile)]));
  return {
    schemaVersion: MOCK_STORE_SCHEMA_VERSION,
    viewerStateByUser: { ...seededViewers, [currentId]: viewer },
    profile: activeProfile,
    privateProfile: viewer.privateProfile,
    mediaAssets: {},
    userBadges: [],
    activityByUser: {},
    myPosts: [],
    functionPosts: [],
    functionInteractions: {
      acceptedErrandIds: [],
      reservedSkillIds: [],
      joinedBuddyIds: [],
      buddyStatusById: {},
      clueLostIds: [],
      resolvedLostIds: [],
      huggedTreeholeIds: [],
      errandStatusById: {},
      lostFoundStatusById: {},
      marketStatusById: {},
    },
    drafts: viewer.drafts,
    reportRecords: viewer.reportRecords,
    postEdits: {},
    deletedPostIds: [],
    myComments: buildInitialComments(),
    deletedCommentIds: [],
    likedPostIds: viewer.likedPostIds,
    savedPostIds: viewer.savedPostIds,
    joinedCircleSlugs: viewer.joinedCircleSlugs,
    createdCircles: [],
    circleSettings: {},
    circleCheckIns: viewer.circleCheckIns,
    circleContributionEvents: [],
    circleOwnershipInvitations: [],
    capabilityEntitlements: [],
    removedCirclePostIds: {},
    followingIds: viewer.followingIds,
    followers: viewer.followers,
    blockedUserIds: viewer.blockedUserIds,
    feedPreferences: viewer.feedPreferences,
    mutedNotificationCategories: viewer.mutedNotificationCategories,
    userRemarks: viewer.userRemarks,
    notifications: isDefaultUser ? buildInitialNotifications(currentId) : [],
    conversations: viewer.conversations,
    layout: viewer.layout,
    theme: viewer.theme,
    pendingTransactions: [],
    marketReviews: [],
    errandAssignments: [],
    lostFoundCases: [],
    workflowReviews: [],
    workflows: [],
    workflowEvents: [],
    userMarketStats: viewer.userMarketStats,
  };
}

export function readLegacyMockState(base: MockStoreState): MockStoreState {
  if (typeof window === "undefined") {
    return base;
  }

  const next = { ...base };

  try {
    const rawProfile = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (rawProfile) {
      const storedProfile = JSON.parse(rawProfile) as Profile;
      next.profile = {
        ...next.profile,
        ...storedProfile,
        privacySettings: {
          ...next.profile.privacySettings,
          ...storedProfile.privacySettings,
        },
      };
    }
  } catch {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
  }

  try {
    const rawJoined = localStorage.getItem(JOINED_CIRCLES_STORAGE_KEY);
    const parsed = rawJoined ? JSON.parse(rawJoined) : null;
    if (Array.isArray(parsed)) {
      next.joinedCircleSlugs = parsed.filter((item): item is string => typeof item === "string");
    }
  } catch {
    localStorage.removeItem(JOINED_CIRCLES_STORAGE_KEY);
  }

  const storedLayout = localStorage.getItem(LAYOUT_STORAGE_KEY);
  if (isFeedLayout(storedLayout)) {
    next.layout = storedLayout;
  }

  const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  if (isThemeKey(storedTheme)) {
    next.theme = storedTheme;
  }

  return next;
}

export function mergeMockStore(partial: Partial<MockStoreState>): MockStoreState {
  const base = readLegacyMockState(createInitialMockStore());
  const viewerStateByUser = Object.fromEntries(
    Object.entries(partial.viewerStateByUser ?? base.viewerStateByUser).map(
      ([userId, viewer]) => [
        userId,
        {
          ...viewer,
          privateProfile: viewer.privateProfile
            ? {
                address: {
                  ...EMPTY_PRIVATE_ADDRESS,
                  ...viewer.privateProfile.address,
                },
                campusAddress: {
                  ...EMPTY_CAMPUS_ADDRESS,
                  ...viewer.privateProfile.campusAddress,
                },
                socialAccounts: {
                  ...EMPTY_SOCIAL_ACCOUNTS,
                  ...viewer.privateProfile.socialAccounts,
                },
                updatedAt: viewer.privateProfile.updatedAt ?? null,
              }
            : createEmptyPrivateProfile(),
          conversations: normalizeMockConversations(viewer.conversations ?? []),
        },
      ],
    ),
  );
  return {
    ...base,
    ...partial,
    schemaVersion: MOCK_STORE_SCHEMA_VERSION,
    viewerStateByUser,
    mediaAssets: partial.mediaAssets ?? base.mediaAssets,
    userBadges: Array.isArray(partial.userBadges) ? partial.userBadges : base.userBadges,
    activityByUser: partial.activityByUser ?? base.activityByUser,
    profile: partial.profile
      ? {
          ...base.profile,
          ...partial.profile,
          privacySettings: {
            ...base.profile.privacySettings,
            ...partial.profile.privacySettings,
          },
        }
      : base.profile,
    privateProfile: partial.privateProfile
      ? {
          address: {
            ...EMPTY_PRIVATE_ADDRESS,
            ...partial.privateProfile.address,
          },
          campusAddress: {
            ...EMPTY_CAMPUS_ADDRESS,
            ...partial.privateProfile.campusAddress,
          },
          socialAccounts: {
            ...EMPTY_SOCIAL_ACCOUNTS,
            ...partial.privateProfile.socialAccounts,
          },
          updatedAt: partial.privateProfile.updatedAt ?? null,
        }
      : base.privateProfile,
    joinedCircleSlugs: partial.joinedCircleSlugs
      ? uniqueStrings(partial.joinedCircleSlugs)
      : base.joinedCircleSlugs,
    followingIds: partial.followingIds ? uniqueStrings(partial.followingIds) : base.followingIds,
    followers: partial.followers ? uniqueStrings(partial.followers) : base.followers,
    blockedUserIds: partial.blockedUserIds ? uniqueStrings(partial.blockedUserIds) : base.blockedUserIds,
    likedPostIds: partial.likedPostIds ? uniqueStrings(partial.likedPostIds) : base.likedPostIds,
    savedPostIds: partial.savedPostIds ? uniqueStrings(partial.savedPostIds) : base.savedPostIds,
    functionPosts: partial.functionPosts ?? base.functionPosts,
    drafts: Array.isArray(partial.drafts) ? partial.drafts : base.drafts,
    reportRecords: Array.isArray(partial.reportRecords) ? partial.reportRecords : base.reportRecords,
    functionInteractions: partial.functionInteractions
      ? {
          acceptedErrandIds: uniqueStrings(partial.functionInteractions.acceptedErrandIds ?? []),
          reservedSkillIds: uniqueStrings(partial.functionInteractions.reservedSkillIds ?? []),
          joinedBuddyIds: uniqueStrings(partial.functionInteractions.joinedBuddyIds ?? []),
          buddyStatusById: partial.functionInteractions.buddyStatusById ?? {},
          clueLostIds: uniqueStrings(partial.functionInteractions.clueLostIds ?? []),
          resolvedLostIds: uniqueStrings(partial.functionInteractions.resolvedLostIds ?? []),
          huggedTreeholeIds: uniqueStrings(partial.functionInteractions.huggedTreeholeIds ?? []),
          errandStatusById: partial.functionInteractions.errandStatusById ?? {},
          lostFoundStatusById: partial.functionInteractions.lostFoundStatusById ?? {},
          marketStatusById: partial.functionInteractions.marketStatusById ?? {},
        }
      : base.functionInteractions,
    feedPreferences: partial.feedPreferences
      ? {
          mutedSourceSlugs: uniqueStrings(partial.feedPreferences.mutedSourceSlugs ?? []),
          mutedContentTypes: uniqueStrings(partial.feedPreferences.mutedContentTypes ?? []),
        }
      : base.feedPreferences,
    mutedNotificationCategories: partial.mutedNotificationCategories
      ? (uniqueStrings(partial.mutedNotificationCategories).filter((item): item is MockNotificationCategory =>
          item === "likes" || item === "comments" || item === "follows" || item === "system",
        ))
      : base.mutedNotificationCategories,
    userRemarks: partial.userRemarks ?? base.userRemarks,
    notifications: normalizeNotifications(
      Array.isArray(partial.notifications) ? partial.notifications : base.notifications,
      partial.profile?.id ?? base.profile.id,
    ),
    conversations: normalizeMockConversations(
      Array.isArray(partial.conversations)
        ? partial.conversations
        : base.conversations,
    ),
    createdCircles: partial.createdCircles ? uniqueCircles(partial.createdCircles) : base.createdCircles,
    circleSettings: partial.circleSettings ?? base.circleSettings,
    circleCheckIns: partial.circleCheckIns ?? base.circleCheckIns,
    circleContributionEvents: Array.isArray(partial.circleContributionEvents) ? partial.circleContributionEvents : base.circleContributionEvents,
    circleOwnershipInvitations: Array.isArray(partial.circleOwnershipInvitations) ? partial.circleOwnershipInvitations : base.circleOwnershipInvitations,
    capabilityEntitlements: Array.isArray(partial.capabilityEntitlements) ? partial.capabilityEntitlements : base.capabilityEntitlements,
    removedCirclePostIds: partial.removedCirclePostIds ?? base.removedCirclePostIds,
    deletedPostIds: partial.deletedPostIds
      ? uniqueStrings(partial.deletedPostIds)
      : base.deletedPostIds,
    deletedCommentIds: partial.deletedCommentIds
      ? uniqueStrings(partial.deletedCommentIds)
      : base.deletedCommentIds,
    pendingTransactions: Array.isArray(partial.pendingTransactions) ? partial.pendingTransactions : base.pendingTransactions,
    marketReviews: Array.isArray(partial.marketReviews) ? partial.marketReviews : base.marketReviews,
    errandAssignments: Array.isArray(partial.errandAssignments) ? partial.errandAssignments : base.errandAssignments,
    lostFoundCases: Array.isArray(partial.lostFoundCases) ? partial.lostFoundCases : base.lostFoundCases,
    workflowReviews: Array.isArray(partial.workflowReviews) ? partial.workflowReviews : base.workflowReviews,
    workflows: Array.isArray(partial.workflows) ? partial.workflows : base.workflows,
    workflowEvents: Array.isArray(partial.workflowEvents) ? partial.workflowEvents : base.workflowEvents,
    userMarketStats: partial.userMarketStats ?? base.userMarketStats,
  };
}

export function readMockStoreFromStorage() {
  if (typeof window === "undefined") {
    return createInitialMockStore();
  }

  const raw = localStorage.getItem(MOCK_STORE_STORAGE_KEY);
  try {
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockStoreState>;
      const currentId = getCurrentUserId();
      const legacyOwnerId = parsed.profile?.id ?? currentId;
      const storedVersion = typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : 1;

      if (storedVersion < MOCK_STORE_SCHEMA_VERSION && !localStorage.getItem(MOCK_STORE_BACKUP_KEY)) {
        localStorage.setItem(MOCK_STORE_BACKUP_KEY, raw);
      }

      const migrated: Partial<MockStoreState> = storedVersion < 5
        ? {
            ...parsed,
            myPosts: (parsed.myPosts ?? []).map((item) => ({
              ...item,
              authorId: item.authorId || legacyOwnerId,
            })),
            functionPosts: (parsed.functionPosts ?? []).map((item) => ({
              ...item,
              authorId: item.authorId || legacyOwnerId,
            })),
            myComments: (parsed.myComments ?? []).map((comment) => ({
              ...comment,
              authorId: comment.authorId || legacyOwnerId,
            })),
            createdCircles: (parsed.createdCircles ?? []).map((circle) => ({
              ...circle,
              ownerId: circle.ownerId || legacyOwnerId,
              memberIds: uniqueStrings([...(circle.memberIds ?? []), circle.ownerId || legacyOwnerId]),
            })),
          }
        : parsed;
      const merged = mergeMockStore(migrated);
      const viewerStateByUser = { ...merged.viewerStateByUser };
      const storedViewerStateByUser = migrated.viewerStateByUser ?? {};

      // Stores created before viewer slices kept private state at the root.
      // Preserve that state during migration instead of replacing it with a
      // seeded default viewer that happens to share the same user id.
      if (!storedViewerStateByUser[legacyOwnerId]) {
        viewerStateByUser[legacyOwnerId] = captureViewerState(merged);
      }

      const activeProfile = viewerStateByUser[currentId]?.profile
        ?? getAllUsers().find((user) => user.id === currentId)?.profile
        ?? resolveUserProfile(currentId)
        ?? merged.profile;
      const activeViewer = viewerStateByUser[currentId]
        ? {
            ...createMockViewerState(activeProfile),
            ...viewerStateByUser[currentId],
            profile: {
              ...activeProfile,
              ...viewerStateByUser[currentId].profile,
              privacySettings: {
                ...activeProfile.privacySettings,
                ...viewerStateByUser[currentId].profile.privacySettings,
              },
            },
          }
        : createMockViewerState(activeProfile);

      return applyViewerState(
        { ...merged, viewerStateByUser: { ...viewerStateByUser, [currentId]: activeViewer } },
        activeViewer,
      );
    }
  } catch {
    if (raw) localStorage.setItem(MOCK_STORE_BACKUP_KEY, raw);
    localStorage.removeItem(MOCK_STORE_STORAGE_KEY);
  }

  return readLegacyMockState(createInitialMockStore());
}

export function hasMockStoreBackup() {
  return typeof window !== "undefined" && Boolean(localStorage.getItem(MOCK_STORE_BACKUP_KEY));
}

export function restoreMockStoreBackup() {
  if (typeof window === "undefined") return false;
  const backup = localStorage.getItem(MOCK_STORE_BACKUP_KEY);
  if (!backup) return false;
  try {
    JSON.parse(backup);
    localStorage.setItem(MOCK_STORE_STORAGE_KEY, backup);
    localStorage.removeItem(MOCK_STORE_BACKUP_KEY);
    return true;
  } catch {
    return false;
  }
}

export function persistMockStore(state: MockStoreState) {
  const currentId = getCurrentUserId();
  const conversations = normalizeMockConversations(state.conversations);
  const normalized = {
    ...state,
    conversations,
    schemaVersion: MOCK_STORE_SCHEMA_VERSION,
    viewerStateByUser: {
      ...state.viewerStateByUser,
      [currentId]: captureViewerState({ ...state, conversations }),
    },
  };
  localStorage.setItem(MOCK_STORE_STORAGE_KEY, JSON.stringify(normalized));
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(state.profile));
  localStorage.setItem(JOINED_CIRCLES_STORAGE_KEY, JSON.stringify(state.joinedCircleSlugs));
  localStorage.setItem(LAYOUT_STORAGE_KEY, state.layout);
  localStorage.setItem(THEME_STORAGE_KEY, state.theme);
}

export function formatUnreadCount(count: number) {
  if (count <= 0) return "";
  return count >= 100 ? "99+" : String(count);
}

export function getUnreadSummary(state: MockStoreState) {
  const notificationByCategory = {
    likes: 0,
    comments: 0,
    follows: 0,
    announcements: 0,
    system: 0,
  } satisfies Record<MockNotificationCategory, number>;

  for (const notification of getNotificationsForUser(state)) {
    if (!notification.read) {
      notificationByCategory[notification.category] += 1;
    }
  }

  const dmUnread = state.conversations
    .filter((conversation) => conversation.tab === "dm" && !conversation.blocked)
    .reduce((sum, conversation) => sum + Math.max(0, conversation.unread || 0), 0);
  const groupUnread = state.conversations
    .filter((conversation) => conversation.tab === "group")
    .reduce((sum, conversation) => sum + Math.max(0, conversation.unread || 0), 0);
  const notificationUnread = Object.values(notificationByCategory).reduce((sum, count) => sum + count, 0);

  return {
    notificationByCategory,
    notificationUnread,
    dmUnread,
    groupUnread,
    chatUnread: dmUnread + groupUnread,
    totalUnread: notificationUnread + dmUnread + groupUnread,
  };
}

export function getNotificationsForUser(state: MockStoreState, userId = getCurrentUserId()) {
  return state.notifications.filter((notification) => (notification.recipientId ?? state.profile.id) === userId);
}

export function getRemarkDisplay(
  state: MockStoreState,
  profileId: string | undefined,
  fallbackName: string,
) {
  const remark = profileId ? state.userRemarks[profileId] : undefined;
  const currentName = remark?.currentName || fallbackName;
  const remarkName = remark?.remarkName?.trim();

  return {
    displayName: remarkName || currentName,
    secondaryName: remarkName ? `当前昵称：${currentName}` : "",
    hasRemark: Boolean(remarkName),
  };
}

export function normalizeCircle(circle: Circle, settings?: MockCircleSettings): Circle {
  const heatBoost = settings?.heatBoost ?? 0;
  const type = settings ? circle.type ?? (circle.isOfficial ? "official" : "user") : circle.type ?? (circle.isOfficial ? "official" : "user");
  const sourceAccess = settings?.access ?? circle.access;
  const normalizedAccess =
    type === "official"
      ? "default"
      : sourceAccess === "approval"
        ? "approval"
        : "public";

  return {
    ...circle,
    ownerId: settings?.ownerId ?? circle.ownerId,
    ownerName: settings?.ownerName ?? circle.ownerName,
    name: settings?.name ?? circle.name,
    category: settings?.category ?? circle.category,
    description: settings?.description ?? circle.description,
    coverNote: settings?.coverNote ?? circle.coverNote,
    customNotice: settings?.customNotice ?? circle.customNotice,
    rules: settings?.rules ?? circle.rules ?? circle.customNotice ?? "",
    announcement: settings?.announcement ?? circle.announcement ?? circle.customNotice ?? "",
    tags: settings?.tags ?? circle.tags,
    type,
    access: normalizedAccess,
    visibility:
      type === "official"
        ? "public"
        : (settings?.visibility ?? circle.visibility ?? "public"),
    lifecycleStatus: settings?.lifecycleStatus ?? circle.lifecycleStatus ?? "active",
    archivedAt: settings?.archivedAt ?? circle.archivedAt,
    archiveReason: settings?.archiveReason ?? circle.archiveReason,
    password: "",
    adminIds: settings?.adminIds ?? circle.adminIds ?? [],
    memberIds: uniqueStrings([
      ...(settings?.memberIds ?? circle.memberIds ?? []),
      ...(type === "official" ? [getCurrentUserId()] : []),
    ]),
    joinRequests: [],
    muted: settings?.muted ?? circle.muted ?? false,
    hidden: settings?.hidden ?? circle.hidden ?? false,
    mutedMemberIds: settings?.mutedMemberIds ?? circle.mutedMemberIds ?? [],
    pinnedPostIds: settings?.pinnedPostIds ?? circle.pinnedPostIds ?? [],
    isOfficial: type === "official",
    activeToday: settings?.activeToday ?? circle.activeToday + heatBoost,
    checkInCount: circle.checkInCount ?? circle.activeToday,
  };
}

export function getAllCircles(state: MockStoreState) {
  return uniqueCircles([...circles, ...state.createdCircles]).map((circle) =>
    normalizeCircle(circle, state.circleSettings[circle.slug]),
  );
}

export function getCircleFromStore(state: MockStoreState, slug: string) {
  return getAllCircles(state).find((circle) => circle.slug === slug);
}

export function isCircleOwner(circle: Circle | undefined, profileId = getCurrentUserId()) {
  return Boolean(circle?.ownerId && circle.ownerId === profileId);
}

export function isOfficialCircle(circle: Circle | undefined) {
  return circle?.type === "official" || circle?.isOfficial === true || circle?.access === "default";
}

export function getHiddenFunctionCircles(state: MockStoreState) {
  return getAllCircles(state).filter((circle) => isOfficialCircle(circle) && circle.hidden);
}

export function isCircleAdmin(circle: Circle | undefined, profileId = getCurrentUserId()) {
  return Boolean(circle?.adminIds?.includes(profileId));
}

export function canManageCircle(circle: Circle | undefined, profileId = getCurrentUserId()) {
  return !isOfficialCircle(circle) && (isCircleOwner(circle, profileId) || isCircleAdmin(circle, profileId));
}

export function getCircleMemberIds(circle: Circle | undefined) {
  return uniqueStrings([
    ...(circle?.memberIds ?? []),
    ...(circle?.ownerId && circle.ownerId !== "system" ? [circle.ownerId] : []),
    ...(isOfficialCircle(circle) ? [getCurrentUserId()] : []),
  ]);
}

export function getRemovedCirclePostIds(state: MockStoreState, slug: string) {
  return state.removedCirclePostIds[slug] ?? [];
}

export function isUserBlocked(state: MockStoreState, profileId?: string) {
  return isUserBlockedForViewer(state, profileId, getCurrentUserId());
}

export function isUserBlockedForViewer(
  state: MockStoreState,
  profileId: string | undefined,
  viewerId: string,
) {
  return Boolean(profileId && profileId !== viewerId && getViewerBlockedIds(state, viewerId).includes(profileId));
}

export function isContentOwner(item: { authorId?: string; publisherId?: string; sellerId?: string; providerId?: string; initiatorId?: string }, userId: string = getCurrentUserId()) {
  return item.authorId === userId || item.publisherId === userId || item.sellerId === userId || item.providerId === userId || item.initiatorId === userId;
}

export function getBlockedUsers(state: MockStoreState) {
  return profiles.filter((profile) => isUserBlocked(state, profile.id));
}

export function filterBlockedContent<T extends { authorId?: string }>(state: MockStoreState, items: T[]) {
  return items.filter((item) => !isUserBlocked(state, item.authorId));
}

export function filterBlockedComments<T extends { authorId: string }>(state: MockStoreState, comments: T[]) {
  return comments.filter((comment) => !isUserBlocked(state, comment.authorId));
}

export function isPostDeleted(state: MockStoreState, detailId: string) {
  return state.deletedPostIds.includes(detailId);
}

export function getPostInteractions(
  state: MockStoreState,
  input:
    | string
    | {
        detailId?: string;
        id?: string;
        stats?: { likes: number; comments: number; saves: number };
        likes?: number;
        commentsCount?: number;
        saves?: number;
        comments?: { id: string }[];
      },
  viewerId = getCurrentUserId(),
) {
  const detailId = typeof input === "string" ? input : input.detailId ?? input.id ?? "";
  const baseLikes = typeof input === "string" ? 0 : input.stats?.likes ?? input.likes ?? 0;
  const baseComments = typeof input === "string" ? 0 : input.stats?.comments ?? input.commentsCount ?? 0;
  const baseSaves = typeof input === "string" ? 0 : input.stats?.saves ?? input.saves ?? 0;
  const deletedStaticComments =
    typeof input === "string"
      ? 0
      : (input.comments ?? []).filter((comment) => state.deletedCommentIds.includes(comment.id)).length;
  const localComments = state.myComments.filter(
    (comment) =>
      comment.postId === detailId &&
      comment.localOnly &&
      !state.deletedCommentIds.includes(comment.id),
  ).length;
  const viewer = viewerId === state.profile.id ? state : state.viewerStateByUser[viewerId];
  const liked = (viewer?.likedPostIds ?? []).includes(detailId);
  const saved = (viewer?.savedPostIds ?? []).includes(detailId);

  return {
    liked,
    saved,
    likes: Math.max(0, baseLikes + (liked ? 1 : 0)),
    comments: Math.max(0, baseComments + localComments - deletedStaticComments),
    saves: Math.max(0, baseSaves + (saved ? 1 : 0)),
  };
}

export function applyPostInteractions(state: MockStoreState, item: HomeFeedItem, viewerId = getCurrentUserId()): HomeFeedItem {
  const interactions = getPostInteractions(state, item, viewerId);

  return {
    ...item,
    stats: {
      likes: interactions.likes,
      comments: interactions.comments,
      saves: interactions.saves,
    },
  };
}

export function isExpired(expiresAt?: string) {
  if (!expiresAt) return false;
  const time = Date.parse(expiresAt);
  return Number.isFinite(time) && time <= Date.now();
}

export function getMutedContentType(item: Pick<HomeFeedItem, "featureType" | "kind">) {
  return item.featureType ?? item.kind;
}

export function getFeedSourceLabel(item: Pick<HomeFeedItem, "source" | "sourceSlug">) {
  return item.sourceSlug || item.source;
}

export function isSourceMuted(state: MockStoreState, item: Pick<HomeFeedItem, "sourceSlug" | "source">, viewerId = getCurrentUserId()) {
  const sourceKey = getFeedSourceLabel(item);
  const preferences = viewerId === state.profile.id ? state.feedPreferences : state.viewerStateByUser[viewerId]?.feedPreferences;
  return Boolean(sourceKey && preferences?.mutedSourceSlugs.includes(sourceKey));
}

export function isContentTypeMuted(state: MockStoreState, item: Pick<HomeFeedItem, "featureType" | "kind">, viewerId = getCurrentUserId()) {
  const preferences = viewerId === state.profile.id ? state.feedPreferences : state.viewerStateByUser[viewerId]?.feedPreferences;
  return Boolean(preferences?.mutedContentTypes.includes(getMutedContentType(item)));
}

export function isFeedItemMuted(state: MockStoreState, item: HomeFeedItem, viewerId = getCurrentUserId()) {
  return isSourceMuted(state, item, viewerId) || isContentTypeMuted(state, item, viewerId);
}

export function normalizeFeedItemSource(item: HomeFeedItem): HomeFeedItem {
  if (item.kind === "treehole" || item.featureType === "treehole" || item.sourceSlug === "treehole") {
    return {
      ...item,
      source: "树洞与吐槽",
      sourceSlug: "treehole",
      sourceType: "feature",
      featureType: "treehole",
      anonymous: true,
      authorName: "匿名同学",
      authorInitials: "匿",
    };
  }

  if (item.sourceType && item.sourceSlug) {
    return item;
  }

  const circle = circles.find((candidate) => candidate.name === item.source);
  if (circle) {
    return {
      ...item,
      sourceSlug: circle.slug,
      sourceType: circle.type === "official" ? "feature" : "circle",
      featureType: circle.featureType,
    };
  }

  return {
    ...item,
    sourceType: item.sourceType ?? "hall",
  };
}

function getStoredStatus(state: MockStoreState, item: MockFunctionPost) {
  const data = item.functionData ?? {};

  if (item.featureType === "market") {
    const transaction = getMarketTransaction(state, item.detailId);
    if (transaction?.status === "completed") return "已售出";
    if (transaction?.status === "reserved" || transaction?.status === "seller_confirmed" || transaction?.status === "pending") return "已预定";
    return state.functionInteractions.marketStatusById[item.detailId] ?? data.status;
  }

  if (item.featureType === "errand") {
    const assignment = getErrandAssignment(state, item.detailId);
    if (assignment?.status === "completed") return "已完成";
    if (assignment?.status === "awaiting_confirmation") return "待确认";
    if (assignment?.status === "in_progress") return "进行中";
    if (assignment?.status === "cancelled") return "已取消";
    return state.functionInteractions.errandStatusById[item.detailId] ?? data.status;
  }

  if (item.featureType === "lost") {
    const acceptedCase = getLostFoundCases(state, item.detailId).find((record) => record.status === "accepted" || record.status === "handoff_pending" || record.status === "completed");
    if (acceptedCase?.status === "completed") return acceptedCase.kind === "claim" ? "已归还" : "已找回";
    if (acceptedCase) return "认领中";
    return state.functionInteractions.lostFoundStatusById[item.detailId] ?? data.status;
  }

  return data.status ?? item.status;
}

export function getMarketTransaction(state: MockStoreState, productId: string) {
  return state.pendingTransactions.find((transaction) => transaction.productId === productId && transaction.status !== "cancelled");
}

export function getErrandAssignment(state: MockStoreState, taskId: string) {
  return state.errandAssignments.find((assignment) => assignment.taskId === taskId && assignment.status !== "cancelled");
}

export function getLostFoundCases(state: MockStoreState, postId: string) {
  return state.lostFoundCases.filter((record) => record.postId === postId);
}

export type FunctionActionKey =
  | "edit"
  | "delete"
  | "contact"
  | "market-request"
  | "market-accept"
  | "market-handoff"
  | "market-receive"
  | "market-cancel"
  | "errand-accept"
  | "errand-deliver"
  | "errand-confirm"
  | "errand-cancel"
  | "lost-submit"
  | "lost-accept"
  | "lost-handoff"
  | "lost-complete"
  | "review";

export function getAvailableFunctionActions(state: MockStoreState, item: MockFunctionPost, actorId = getCurrentUserId()) {
  const actions = new Set<FunctionActionKey>();
  const own = item.authorId === actorId;
  const status = getFunctionPostStatus(state, item);
  if (own) actions.add("delete");
  else actions.add("contact");

  if (item.featureType === "market") {
    const transaction = getMarketTransaction(state, item.detailId);
    if (own && !transaction && status !== "已售出") actions.add("edit");
    if (!own && !transaction && status === "active") actions.add("market-request");
    if (own && transaction?.status === "requested") actions.add("market-accept");
    if (own && transaction?.status === "reserved") actions.add("market-handoff");
    if (transaction?.buyerId === actorId && (transaction.status === "seller_confirmed" || transaction.status === "pending")) actions.add("market-receive");
    if (transaction && transaction.status !== "completed" && [transaction.sellerId, transaction.buyerId].includes(actorId)) actions.add("market-cancel");
    if (transaction?.status === "completed" && [transaction.sellerId, transaction.buyerId].includes(actorId)) actions.add("review");
  }

  if (item.featureType === "errand") {
    const assignment = getErrandAssignment(state, item.detailId);
    if (own && !assignment && status === "待接单") actions.add("edit");
    if (!own && !assignment && status === "待接单") actions.add("errand-accept");
    if (assignment?.runnerId === actorId && assignment.status === "in_progress") {
      actions.add("errand-deliver");
      actions.add("errand-cancel");
    }
    if (assignment?.publisherId === actorId && assignment.status === "awaiting_confirmation") actions.add("errand-confirm");
    if (assignment?.status === "completed" && [assignment.publisherId, assignment.runnerId].includes(actorId)) actions.add("review");
  }

  if (item.featureType === "lost") {
    const cases = getLostFoundCases(state, item.detailId);
    const activeCase = cases.find((record) => record.status === "accepted" || record.status === "handoff_pending" || record.status === "completed");
    const submitted = cases.find((record) => record.status === "submitted");
    if (own && !activeCase && !["已找回", "已归还", "已关闭"].includes(status)) actions.add("edit");
    if (!own && !activeCase && !submitted && !["已找回", "已归还", "已关闭"].includes(status)) actions.add("lost-submit");
    if (own && submitted && !activeCase) actions.add("lost-accept");
    if (own && activeCase?.kind === "claim" && activeCase.status === "accepted") actions.add("lost-handoff");
    if (activeCase && ((activeCase.kind === "clue" && activeCase.publisherId === actorId && activeCase.status === "accepted") || (activeCase.kind === "claim" && activeCase.participantId === actorId && activeCase.status === "handoff_pending"))) actions.add("lost-complete");
  }

  return actions;
}

export type ViewerCapabilities = {
  viewerId: string;
  role: "owner" | "participant" | "viewer";
  isOwner: boolean;
  isParticipant: boolean;
  isVerifiedAuthor: boolean;
  canManage: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canReport: boolean;
  canBlockAuthor: boolean;
};

export function getViewerCapabilities(
  state: MockStoreState,
  item: { detailId: string; authorId?: string; publisherId?: string; sellerId?: string; providerId?: string; initiatorId?: string },
  viewerId = getCurrentUserId(),
): ViewerCapabilities {
  const isOwner = isContentOwner(item, viewerId);
  const isParticipant = !isOwner && (
    state.pendingTransactions.some((record) => record.productId === item.detailId && record.buyerId === viewerId && record.status !== "cancelled")
    || state.errandAssignments.some((record) => record.taskId === item.detailId && record.runnerId === viewerId && record.status !== "cancelled")
    || state.lostFoundCases.some((record) => record.postId === item.detailId && record.participantId === viewerId && !["cancelled", "rejected"].includes(record.status))
  );
  const authorId = item.authorId ?? item.publisherId ?? item.sellerId ?? item.providerId ?? item.initiatorId;
  const author = authorId === state.profile.id
    ? state.profile
    : state.viewerStateByUser[authorId ?? ""]?.profile ?? getProfile(authorId ?? "");

  return {
    viewerId,
    role: isOwner ? "owner" : isParticipant ? "participant" : "viewer",
    isOwner,
    isParticipant,
    isVerifiedAuthor: Boolean(author?.verified),
    canManage: isOwner,
    canEdit: isOwner,
    canDelete: isOwner,
    canReport: !isOwner,
    canBlockAuthor: Boolean(authorId && !isOwner && authorId !== viewerId),
  };
}

export function getFunctionPostStatus(state: MockStoreState, item: MockFunctionPost): ExpirableStatus {
  const data = item.functionData ?? {};

  if (isExpired(typeof data.expiresAt === "string" ? data.expiresAt : item.expiresAt)) {
    return "已过期";
  }

  const status = getStoredStatus(state, item);
  return typeof status === "string" && status ? (status as ExpirableStatus) : "active";
}

export function isActiveForHall(state: MockStoreState, item: HomeFeedItem) {
  if (!item.featureType) return item.status !== "hidden" && item.status !== "closed";
  if (item.featureType === "treehole" || item.featureType === "skills") return true;

  const functionItem = item as MockFunctionPost;
  const status = getFunctionPostStatus(state, functionItem);

  if (item.featureType === "errand") {
    return status === "待接单";
  }

  if (item.featureType === "lost") {
    return status === "寻找中" || status === "待认领";
  }

  if (item.featureType === "market" || item.featureType === "buddy") {
    return status !== "已过期" && status !== "已关闭" && status !== "已售出" && status !== "已下架" && status !== "已预定";
  }

  return true;
}

export function getFunctionPosts(state: MockStoreState, featureType?: CircleFeatureType) {
  const items = featureType
    ? state.functionPosts.filter((item) => item.featureType === featureType)
    : state.functionPosts;

  return filterBlockedContent(state, items)
    .filter((item) => !state.deletedPostIds.includes(item.detailId))
    .map((item) => ({ ...item, detailHref: getPostDetailHref(item) }));
}

export type ContentCatalogQuery = {
  viewerId: string;
  mode: "hall" | "feature" | "search";
  type?: CircleFeatureType;
  status?: ExpirableStatus;
  cursor?: string;
  limit?: number;
};

function getViewerBlockedIds(state: MockStoreState, viewerId: string) {
  if (viewerId === state.profile.id) return state.blockedUserIds;
  return state.viewerStateByUser[viewerId]?.blockedUserIds ?? [];
}

function applyStoredPostEdit<T extends HomeFeedItem>(item: T, edit?: MockPostEdit): T {
  if (!edit) return item;
  const mediaAssetIds = edit.mediaAssetIds ?? item.mediaAssetIds;
  const functionDataPatch =
    edit.functionData && "functionData" in item
      ? {
          functionData: {
            ...((item as MockFunctionPost).functionData ?? {}),
            ...edit.functionData,
          },
        }
      : {};
  return {
    ...item,
    title: edit.title,
    excerpt: edit.excerpt,
    tags: edit.tags ?? item.tags,
    status: edit.status ?? item.status,
    publicationState: edit.publicationState ?? item.publicationState,
    scheduledAt:
      edit.scheduledAt !== undefined ? edit.scheduledAt : item.scheduledAt,
    publishedAt:
      edit.publishedAt !== undefined ? edit.publishedAt : item.publishedAt,
    mediaAssetIds,
    mediaType: edit.mediaAssetIds ? ((mediaAssetIds?.length ?? 0) ? "image" : "text") : item.mediaType,
    presentation: edit.mediaAssetIds
      ? (mediaAssetIds?.length ?? 0)
        ? "media"
        : item.featureType
          ? "feature"
          : "text"
      : item.presentation,
    ...functionDataPatch,
  } as T;
}

export function getCatalogFunctionPosts(
  state: MockStoreState,
  query: ContentCatalogQuery = {
    viewerId: getCurrentUserId(),
    mode: "feature",
  },
) {
  const blockedIds = new Set(getViewerBlockedIds(state, query.viewerId));
  const merged = [...state.functionPosts, ...getStaticFunctionPosts()]
    .filter((item, index, list) => list.findIndex((candidate) => candidate.detailId === item.detailId) === index)
    .filter((item) => !query.type || item.featureType === query.type)
    .filter((item) => !state.deletedPostIds.includes(item.detailId))
    .filter((item) => !blockedIds.has(item.authorId))
    .map((item) => {
      const edit = state.postEdits[item.detailId];
      const edited = applyStoredPostEdit(item, edit);
      const withFunctionData = edit?.functionData
        ? { ...edited, functionData: { ...item.functionData, ...edit.functionData } }
        : edited;
      return applyPostInteractions(state, {
        ...withFunctionData,
        detailHref: getPostDetailHref(withFunctionData),
      }, query.viewerId) as MockFunctionPost;
    })
    .filter((item) => !query.status || getFunctionPostStatus(state, item) === query.status)
    .filter((item) => query.mode !== "search" || getFunctionPostStatus(state, item) !== "已过期")
    .filter((item) => query.mode !== "hall" || (!isFeedItemMuted(state, item, query.viewerId) && isActiveForHall(state, item)));

  const cursorIndex = query.cursor
    ? merged.findIndex((item) => item.detailId === query.cursor)
    : -1;
  const start = cursorIndex >= 0 ? cursorIndex + 1 : 0;
  return typeof query.limit === "number" ? merged.slice(start, start + query.limit) : merged.slice(start);
}

export const ContentCatalog = {
  query(state: MockStoreState, query: ContentCatalogQuery) {
    return getCatalogFunctionPosts(state, query);
  },
};

function staticMarketToFeedItem(item: (typeof marketGoods)[number]): HomeFeedItem {
  return {
    id: `static-${item.id}`,
    detailId: item.id,
    detailHref: `/circles/market`, // 静态数据无详情页，跳转到市场页
    kind: "market",
    title: item.title,
    excerpt: item.description,
    source: "二手市场",
    sourceSlug: "market",
    sourceType: "feature",
    featureType: "market",
    authorId: item.sellerId,
    authorName: item.sellerName,
    authorInitials: item.sellerInitials,
    campus: "广外校园",
    createdAt: item.listedAt,
    tags: item.tags,
    auditStatus: "approved",
    visualTone: "teal",
    meta: "闲置",
    summaryMeta: `${item.price} · ${item.condition} · ${item.location}`,
    mediaType: "image",
    mediaPlaceholder: "校园闲置好物",
    stats: { likes: 0, comments: 0, saves: 0 },
  };
}

function staticFeatureBase(input: {
  id: string;
  featureType: CircleFeatureType;
  source: string;
  sourceSlug: string;
  title: string;
  excerpt: string;
  authorId: string;
  authorName: string;
  authorInitials?: string;
  createdAt?: string;
  tags?: string[];
  status?: ExpirableStatus;
  visualTone?: HomeFeedItem["visualTone"];
  mediaType?: HomeFeedItem["mediaType"];
  functionData: MockFunctionPost["functionData"];
}): MockFunctionPost {
  const value = (key: string) => {
    const raw = input.functionData[key];
    return typeof raw === "string" || typeof raw === "number" ? String(raw) : "";
  };
  const summaryMeta = input.featureType === "market"
    ? [value("price"), value("condition"), value("location")]
    : input.featureType === "errand"
      ? [value("reward"), value("deadline"), [value("start"), value("end")].filter(Boolean).join(" → ")]
      : input.featureType === "skills"
        ? [value("price"), value("availableTime")]
        : input.featureType === "buddy"
          ? [value("time"), value("location"), value("targetPeople") ? `${value("currentPeople") || "1"}/${value("targetPeople")} 人` : ""]
          : input.featureType === "lost"
            ? [value("kind") === "found" ? "捡到" : "丢失", value("status"), value("location")]
            : [];
  return {
    id: `static-${input.id}`,
    detailId: input.id,
    detailHref: getFeaturePostDetailHref(input.id),
    kind: input.featureType === "market" ? "market" : "post",
    title: input.title,
    excerpt: input.excerpt,
    source: input.source,
    sourceSlug: input.sourceSlug,
    sourceType: "feature",
    featureType: input.featureType,
    authorId: input.authorId,
    authorName: input.authorName,
    authorInitials: input.authorInitials ?? input.authorName.slice(0, 1),
    campus: "广外校园",
    createdAt: input.createdAt ?? "今天",
    tags: input.tags ?? [],
    auditStatus: "approved",
    visualTone: input.visualTone ?? "teal",
    meta: input.source,
    summaryMeta: summaryMeta.filter(Boolean).join(" · ") || input.source,
    status: input.status,
    mediaType: input.mediaType ?? "text",
    mediaPlaceholder: input.source,
    stats: { likes: 0, comments: 0, saves: 0 },
    functionData: input.functionData,
    moderationStatus: "published",
  };
}

export function getStaticFunctionPosts(): MockFunctionPost[] {
  const markets = marketGoods.map((item) =>
    staticFeatureBase({
      id: item.id,
      featureType: "market",
      source: "二手市场",
      sourceSlug: "market",
      title: item.title,
      excerpt: item.description,
      authorId: item.sellerId,
      authorName: item.sellerName,
      authorInitials: item.sellerInitials,
      createdAt: item.listedAt,
      tags: item.tags,
      status: item.status ?? "active",
      visualTone: "gold",
      mediaType: "image",
      functionData: {
        price: item.price,
        originalPrice: item.originalPrice,
        condition: item.condition,
        category: item.category,
        location: item.location,
        status: item.status ?? "active",
        safetyTip: item.safetyTip,
        expiresAt: item.expiresAt,
      },
    }),
  );
  const errands = errandTasks.map((item) =>
    staticFeatureBase({
      id: item.id,
      featureType: "errand",
      source: "校园跑腿",
      sourceSlug: "errand",
      title: item.title,
      excerpt: item.description,
      authorId: item.publisherId ?? "u-chen",
      authorName: item.publisher,
      createdAt: item.createdAt,
      status: item.status,
      visualTone: "coral",
      functionData: {
        taskType: item.type,
        reward: item.reward,
        deadline: item.deadline,
        start: item.from,
        end: item.to,
        urgency: item.urgency,
        status: item.status,
        safetyTip: item.safetyTip,
        expiresAt: item.expiresAt,
      },
    }),
  );
  const skills = skillServices.map((item) =>
    staticFeatureBase({
      id: item.id,
      featureType: "skills",
      source: "技能服务",
      sourceSlug: "skills",
      title: item.title,
      excerpt: item.intro,
      authorId: item.providerId,
      authorName: item.providerName,
      authorInitials: item.providerInitials,
      tags: item.tags,
      status: "active",
      functionData: {
        serviceType: item.type,
        price: item.price,
        availableTime: item.availableTime,
        rating: item.rating,
        praiseCount: item.praiseCount,
        note: item.note,
        status: "active",
      },
    }),
  );
  const buddies = buddyMatches.map((item) =>
    staticFeatureBase({
      id: item.id,
      featureType: "buddy",
      source: "找搭子",
      sourceSlug: "buddy",
      title: item.title,
      excerpt: item.description,
      authorId: item.initiatorId ?? "u-chen",
      authorName: item.initiator,
      createdAt: item.createdAt,
      tags: item.tags,
      status: item.status ?? "active",
      visualTone: "blue",
      functionData: {
        buddyType: item.type,
        time: item.time,
        location: item.location,
        currentPeople: item.currentPeople,
        targetPeople: item.targetPeople,
        preference: item.preference,
        status: item.status ?? "active",
        expiresAt: item.expiresAt,
      },
    }),
  );
  const lost = lostFoundEntries.map((item) =>
    staticFeatureBase({
      id: item.id,
      featureType: "lost",
      source: "失物招领",
      sourceSlug: "lost-found",
      title: item.itemName,
      excerpt: item.description,
      authorId: item.publisherId ?? "u-chen",
      authorName: item.publisher,
      createdAt: item.createdAt,
      status: item.status,
      visualTone: "teal",
      mediaType: "image",
      functionData: {
        kind: item.kind === "捡到" ? "found" : "lost",
        location: item.location,
        happenedAt: item.time,
        feature: item.feature,
        status: item.status,
        claimTip: item.claimTip,
        thankMessage: item.thankMessage,
        expiresAt: item.expiresAt,
      },
    }),
  );

  return [...markets, ...errands, ...skills, ...buddies, ...lost];
}

export function getFunctionPostById(state: MockStoreState, detailId: string) {
  const item = state.functionPosts.find((post) => post.detailId === detailId)
    ?? getStaticFunctionPosts().find((post) => post.detailId === detailId);
  if (!item || state.deletedPostIds.includes(detailId) || isUserBlocked(state, item.authorId)) return undefined;
  const edit = state.postEdits[detailId];
  const baseEditedItem = applyStoredPostEdit(item, edit);
  const editedItem = edit?.functionData
    ? {
        ...baseEditedItem,
        functionData: { ...item.functionData, ...edit.functionData },
      }
    : baseEditedItem;
  return applyPostInteractions(state, editedItem) as MockFunctionPost;
}

export function getAllFeedItems(state: MockStoreState, viewerId = getCurrentUserId()) {
  return [
    ...ContentCatalog.query(state, { viewerId, mode: "hall" }),
    ...state.myPosts,
    ...homeFeed,
    ...posts.map((post) => postToFeedItem(post)),
  ].map((item) => normalizeFeedItemSource(item)).map((item) => ({ ...item, detailHref: getPostDetailHref(item) })).map((item) => {
    const edit = state.postEdits[item.detailId];
    return applyStoredPostEdit(item, edit);
  }).map((item) => applyPostInteractions(state, item, viewerId)).filter((item, index, list) => {
    const scheduledReady =
      item.publicationState === "scheduled" &&
      item.auditStatus === "approved" &&
      Boolean(item.scheduledAt) &&
      new Date(item.scheduledAt!).getTime() <= Date.now();
    if (
      item.publicationState &&
      item.publicationState !== "published" &&
      !scheduledReady
    ) {
      return false;
    }
    if (item.authorId !== viewerId && item.visibility === "private") {
      return false;
    }
    if (state.deletedPostIds.includes(item.detailId)) {
      return false;
    }

    if (isUserBlockedForViewer(state, item.authorId, viewerId)) {
      return false;
    }

    if (isFeedItemMuted(state, item, viewerId)) {
      return false;
    }

    if (
      item.sourceType === "circle" &&
      item.sourceSlug &&
      getCircleFromStore(state, item.sourceSlug)?.lifecycleStatus === "archived"
    ) {
      return false;
    }

    if (!isActiveForHall(state, item)) {
      return false;
    }

    return list.findIndex((candidate) => candidate.detailId === item.detailId) === index;
  });
}

export function getMyFeedItems(state: MockStoreState, viewerId = getCurrentUserId()) {
  return [
    ...state.functionPosts.filter((item) => item.authorId === viewerId),
    ...state.myPosts.filter((item) => item.authorId === viewerId),
    ...buildInitialMyPosts(viewerId),
  ].map((item) => ({ ...item, detailHref: getPostDetailHref(item) })).map((item) => {
    const edit = state.postEdits[item.detailId];
    return applyStoredPostEdit(item, edit);
  }).map((item) => applyPostInteractions(state, item, viewerId)).filter((item, index, list) => {
    if (state.deletedPostIds.includes(item.detailId)) {
      return false;
    }

    return list.findIndex((candidate) => candidate.detailId === item.detailId) === index;
  });
}

export function getMyComments(state: MockStoreState, viewerId = getCurrentUserId()) {
  return state.myComments.filter(
    (comment) => comment.authorId === viewerId && !state.deletedCommentIds.includes(comment.id),
  );
}

export function getSavedFeedItems(state: MockStoreState, viewerId = getCurrentUserId()) {
  const savedIds = viewerId === state.profile.id ? state.savedPostIds : state.viewerStateByUser[viewerId]?.savedPostIds ?? [];
  return getAllFeedItems(state, viewerId).filter((item) => savedIds.includes(item.detailId));
}

export function getLikedFeedItems(state: MockStoreState, viewerId = getCurrentUserId()) {
  const likedIds = viewerId === state.profile.id ? state.likedPostIds : state.viewerStateByUser[viewerId]?.likedPostIds ?? [];
  return getAllFeedItems(state, viewerId).filter((item) => likedIds.includes(item.detailId));
}

export type TaskCenterItem = {
  id: string;
  workflowId?: string;
  detailHref: string;
  title: string;
  subtitle: string;
  status: string;
  source: string;
  role: "发布者" | "参与者" | "线索";
  featureType: CircleFeatureType;
};

function functionDataText(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

export function getTaskCenterItems(state: MockStoreState, viewerId = getCurrentUserId()) {
  const market = state.pendingTransactions
    .filter(
      (transaction) =>
        (transaction.buyerId === viewerId || transaction.sellerId === viewerId) &&
        transaction.status !== "cancelled",
    )
    .map((transaction): TaskCenterItem => {
      const post = getFunctionPostById(state, transaction.productId);
      const status = transaction.status === "requested"
        ? "等待卖家"
        : transaction.status === "reserved"
          ? "已预定"
          : transaction.status === "seller_confirmed" || transaction.status === "pending"
            ? "待确认收货"
            : "已完成";
      return {
        id: transaction.productId,
        detailHref: post ? getPostDetailHref(post) : getFeaturePostDetailHref(transaction.productId),
        title: post?.title ?? "二手交易",
        subtitle: `${transaction.price} · ${status}`,
        status: transaction.status === "requested" && transaction.sellerId === viewerId ? "待处理意向" : status,
        source: transaction.sellerId === viewerId ? "我出售的二手" : "我购买的二手",
        role: transaction.sellerId === viewerId ? "发布者" : "参与者",
        featureType: "market",
      };
    });

  const errand = state.errandAssignments
    .filter((assignment) => {
      if (assignment.status === "cancelled") return false;
      const post = getFunctionPostById(state, assignment.taskId);
      return assignment.runnerId === viewerId || post?.authorId === viewerId;
    })
    .map((assignment): TaskCenterItem => {
      const post = getFunctionPostById(state, assignment.taskId);
      const status = assignment.status === "in_progress" ? "进行中" : assignment.status === "awaiting_confirmation" ? "待确认" : "已完成";
      const isOwner = post?.authorId === viewerId;
      return {
        id: assignment.taskId,
        detailHref: post ? getPostDetailHref(post) : getFeaturePostDetailHref(assignment.taskId),
        title: post?.title ?? "跑腿任务",
        subtitle: post ? `${functionDataText(post.functionData.reward, "赏金面议")} · ${functionDataText(post.functionData.start, "起点")} → ${functionDataText(post.functionData.end, "终点")}` : "我接的跑腿",
        status,
        source: isOwner ? "我发布的跑腿" : "我接的跑腿",
        role: isOwner ? "发布者" : "参与者",
        featureType: "errand",
      };
    });

  const lost = state.lostFoundCases
    .filter((record) => {
      if (!["accepted", "handoff_pending", "completed"].includes(record.status)) return false;
      const post = getFunctionPostById(state, record.postId);
      return record.participantId === viewerId || post?.authorId === viewerId;
    })
    .map((record): TaskCenterItem => {
      const post = getFunctionPostById(state, record.postId);
      const status = record.status === "accepted" ? "核对中" : record.status === "handoff_pending" ? "待确认领取" : "已完成";
      const isOwner = post?.authorId === viewerId;
      return {
        id: record.postId,
        detailHref: post ? getPostDetailHref(post) : getFeaturePostDetailHref(record.postId),
        title: post?.title ?? "失物招领",
        subtitle: isOwner
          ? record.kind === "claim" ? "正在核对认领信息" : "正在核实有效线索"
          : record.kind === "claim" ? "我的认领进度" : "我提供的线索",
        status,
        source: record.kind === "claim" ? "认领交接" : "线索核实",
        role: isOwner ? "发布者" : "参与者",
        featureType: "lost",
      };
    });

  const workflowStageLabels: Record<WorkflowStage, string> = {
    intent_pending: "购买意向待处理",
    reserved: "商品已预留",
    handoff_pending: "等待对方确认",
    accepted: "协作进行中",
    completion_submitted: "已提交完成",
    request_pending: "预约待处理",
    scheduled: "预约进行中",
    joined: "小队沟通中",
    confirmation_pending: "等待成员确认",
    submitted: "信息待核对",
    completed: "已完成",
    cancelled: "已取消",
    rejected: "未被采纳",
    declined: "未参加",
    legacy: "历史协作",
  };
  const workflowItems = state.workflows
    .filter(
      (workflow) =>
        ["skills", "buddy"].includes(workflow.entityType) &&
        (workflow.ownerId === viewerId || workflow.participantId === viewerId),
    )
    .map((workflow): TaskCenterItem | null => {
      const post = getFunctionPostById(state, workflow.entityId);
      if (!post) return null;
      const isOwner = workflow.ownerId === viewerId;
      const counterpartId = isOwner ? workflow.participantId : workflow.ownerId;
      const preferredTime = functionDataText(workflow.payload.preferredTime);
      return {
        id: workflow.entityId,
        workflowId: workflow.id,
        detailHref: getPostDetailHref(post),
        title: post.title,
        subtitle:
          workflow.entityType === "skills"
            ? `${preferredTime || "时间待确认"} · ${getProfileName(counterpartId)}`
            : `${getProfileName(counterpartId)} · 本次搭子小队`,
        status: workflowStageLabels[workflow.stage],
        source: workflow.entityType === "skills" ? "技能预约" : "搭子小队",
        role: isOwner ? "发布者" : "参与者",
        featureType: workflow.entityType,
      };
    })
    .filter((item): item is TaskCenterItem => Boolean(item));

  return {
    market,
    errand,
    buddy: workflowItems.filter((item) => item.featureType === "buddy"),
    lost,
    skills: workflowItems.filter((item) => item.featureType === "skills"),
  };
}

export type SearchResultType =
  | "post"
  | "circle"
  | "market"
  | "errand"
  | "skills"
  | "buddy"
  | "lost"
  | "user";

export type SearchResult = {
  id: string;
  type: SearchResultType;
  title: string;
  subtitle: string;
  href: string;
  badge: string;
  avatarUrl?: string | null;
  sourceAvatarUrl?: string | null;
};

function includesKeyword(values: unknown[], keyword: string) {
  if (!keyword) return true;
  const source = values
    .flatMap((value) => (Array.isArray(value) ? value : [value]))
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return source.includes(keyword.toLowerCase());
}

function searchMatchScore(input: {
  title: string;
  tags?: string[];
  body?: string;
  source?: string;
}, keyword: string) {
  const title = input.title.trim().toLowerCase();
  const tags = (input.tags ?? []).map((tag) => tag.trim().toLowerCase());
  const body = `${input.body ?? ""} ${input.source ?? ""}`.toLowerCase();
  if (title === keyword) return 120;
  if (title.startsWith(keyword)) return 100;
  if (tags.some((tag) => tag === keyword)) return 90;
  if (title.includes(keyword)) return 75;
  if (tags.some((tag) => tag.includes(keyword))) return 60;
  if (body.includes(keyword)) return 35;
  return 0;
}

function getSearchableFeedItems(state: MockStoreState, viewerId: string) {
  return [
    ...ContentCatalog.query(state, { viewerId, mode: "search" }),
    ...state.myPosts,
    ...homeFeed,
    ...posts.map((post) => postToFeedItem(post)),
  ]
    .map((item) => normalizeFeedItemSource(item))
    .map((item) => ({ ...item, detailHref: getPostDetailHref(item) }))
    .map((item) => {
      const edit = state.postEdits[item.detailId];
      return applyStoredPostEdit(item, edit);
    })
    .map((item) => applyPostInteractions(state, item, viewerId))
    .filter((item) => !state.deletedPostIds.includes(item.detailId))
    .filter((item) => !isUserBlockedForViewer(state, item.authorId, viewerId))
    .filter((item) => item.auditStatus !== "hidden" && item.auditStatus !== "rejected")
    .filter((item) => !isExpired(item.expiresAt))
    .filter((item, index, list) => list.findIndex((candidate) => candidate.detailId === item.detailId) === index);
}

export function getSearchResults(state: MockStoreState, query: string, viewerId = getCurrentUserId()): SearchResult[] {
  const keyword = query.trim().toLowerCase();
  if (!keyword) return [];
  const feedResults = getSearchableFeedItems(state, viewerId).map((item) => {
    const sourceCircle = item.sourceType === "circle" && item.sourceSlug
      ? getCircleFromStore(state, item.sourceSlug)
      : undefined;
    if (sourceCircle?.lifecycleStatus === "archived") return null;
    return {
      score: searchMatchScore({
        title: item.title,
        tags: item.tags,
        body: `${item.excerpt} ${item.summaryMeta ?? ""}`,
        source: item.source,
      }, keyword) + Math.min(14, item.stats.likes + item.stats.comments * 2),
      result: {
        id: item.detailId,
        type: item.featureType && item.featureType !== "treehole"
          ? item.featureType
          : item.kind === "market" ? "market" : "post",
        title: item.title,
        subtitle: `${item.source} · ${item.excerpt}`,
        href: item.detailHref,
        badge: item.source,
        sourceAvatarUrl: sourceCircle?.avatarUrl ?? null,
      } satisfies SearchResult,
    };
  }).filter((item): item is NonNullable<typeof item> => Boolean(item && item.score > 0));

  const circleResults = getAllCircles(state)
    .filter(
      (circle) =>
        circle.lifecycleStatus !== "archived" &&
        circle.visibility !== "private" &&
        circle.auditStatus === "approved" &&
        !isUserBlockedForViewer(state, circle.ownerId, viewerId),
    )
    .map((circle) => ({
    score: searchMatchScore({ title: circle.name, tags: circle.tags, body: circle.description, source: circle.category }, keyword),
    result: {
      id: circle.slug,
      type: "circle",
      title: circle.name,
      subtitle: circle.description,
      href: `/circles/${circle.slug}`,
      badge: circle.type === "official" ? "功能圈" : "公开圈",
      avatarUrl: circle.avatarUrl ?? null,
    } satisfies SearchResult,
    }))
    .filter((item) => item.score > 0);

  const userResults = getAllUsers().map((user) => user.profile).filter((profile) => !isUserBlockedForViewer(state, profile.id, viewerId)).map((profile) => ({
    score: searchMatchScore({ title: profile.nickname, tags: profile.tags, body: `${profile.handle} ${profile.bio}`, source: profile.college }, keyword),
    result: {
      id: profile.id,
      type: "user",
      title: profile.nickname,
      subtitle: [profile.college, profile.bio].filter(Boolean).join(" · "),
      href: profile.id === viewerId ? "/me" : `/profile/${profile.id}`,
      badge: "同学",
    } satisfies SearchResult,
  })).filter((item) => item.score > 0);

  return [...feedResults, ...circleResults, ...userResults]
    .sort((a, b) => b.score - a.score)
    .map((item) => item.result)
    .filter((item, index, list) => list.findIndex((candidate) => `${candidate.type}-${candidate.id}` === `${item.type}-${item.id}`) === index);
}

export function getPostItemByDetailId(state: MockStoreState, detailId: string) {
  const functionItem = getFunctionPostById(state, detailId);
  if (functionItem) return functionItem;
  return [
    ...getFunctionPosts(state),
    ...state.myPosts,
    ...homeFeed,
    ...posts.map((post) => postToFeedItem(post)),
  ].map((item) => normalizeFeedItemSource(item)).map((item) => {
    const edit = state.postEdits[item.detailId];
    return applyStoredPostEdit(item, edit);
  }).map((item) => applyPostInteractions(state, item)).find((item) => item.detailId === detailId && !state.deletedPostIds.includes(item.detailId) && !isUserBlocked(state, item.authorId));
}

export function getProfileName(profileId: string) {
  return getProfile(profileId)?.nickname ?? "同学";
}

export function getProfileById(state: MockStoreState, profileId: string) {
  if (state.profile.id === profileId) return state.profile;
  return state.viewerStateByUser[profileId]?.profile ?? getProfile(profileId);
}

export function applyProfilePrivacy(
  profile: Profile,
  updates: Partial<PrivacySettings> & {
    dmPermission?: DmPermission;
    profileVisibility?: ProfileVisibility;
  },
) {
  return {
    ...profile,
    privacySettings: {
      ...profile.privacySettings,
      ...updates,
    },
  };
}
