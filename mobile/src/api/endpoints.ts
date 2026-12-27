import { api } from "./client";
import type { AccountDataExport, AccountDataStatus, DeletionInput, DeletionStatus, ExportStatus } from "./account-data-types";
import type { AppealInput, AppealViewModel, ModerationSummary, ReportRecordViewModel } from "./safety-types";
import { NetworkError } from "./envelope";
import { confirmConversationRead, confirmConversationRequest, confirmConversationSettings, messageNotificationActor, messageNotificationCategory } from "../lib/message-integrity";
import type { WorkflowApiDetail, WorkflowApiItem } from "../../../lib/workflow-view-model";
import type { WorkflowActionName } from "../../../lib/workflow-state-machine";
import { buildCircleArchiveInput, loadWorkflowPages } from "../lib/workflow-integrity";
import { confirmCircleMembership, toCircleViewModel, toCommentViewModel, toContentViewModel, toMessageViewModel, toProfileViewModel } from "./normalize";
import type { ServerCirclePostPage, ServerComment, ServerFeedItem, ServerFeedPage, ServerMessage, ServerProfile } from "./server-types";
import type {
  CircleViewModel,
  CircleMember,
  CircleMemberPage,
  CirclePostPage,
  ConversationViewModel,
  FeedPage,
  MediaUploadTicket,
  MessagePage,
  BlockedUser,
  UserPreferences,
  PrivacyPreferences,
  MessageViewModel,
  MobileLoginResult,
  NotificationPage,
  PasswordResetResult,
  PostCommentViewModel,
  ProfileUpdatePayload,
  ManagementContextViewModel,
  RegisterCompleteResult,
  RegisterStartResult,
  RelationshipsPage,
  ReportTargetType,
  SearchPage,
  SessionViewModel,
  UnreadSummary,
  VerifyEmailResult,
  BadgesResponse,
  GrowthResponse,
  MissionsResponse,
  TasksResponse,
  CreatorAnalytics,
  DraftView,
  VerificationRequest,
  ChsiSubmitResult,
  AnnouncementsResponse,
  PublicBadgesResponse,
  ShowcaseSlotInput,
  PlatformRuntimeState,
} from "./types";

/**
 * Typed wrappers over the existing server endpoints.
 *
 * Everything here maps to a route that already existed for the web product; the
 * app adds no business logic of its own. Keeping the mapping in one file makes
 * it obvious which server capabilities the app depends on.
 */

export const sessionApi = {
  /** Probe the current mobile session. Resolves to { authenticated: false } when anonymous. */
  current: () => api.get<SessionViewModel>("/api/auth/session"),
  login: (identifier: string, password: string) =>
    api.post<MobileLoginResult>("/api/auth/mobile/login", { identifier, password }),
  logout: () => api.post<{ loggedOut: boolean }>("/api/auth/mobile/logout"),
};

export const safetyApi = {
  moderation: (signal?: AbortSignal) => api.get<ModerationSummary>("/api/me/moderation", { signal }),
  reports: (signal?: AbortSignal) => api.get<ReportRecordViewModel[]>("/api/me/reports", { signal }),
  appeals: (signal?: AbortSignal) => api.get<AppealViewModel[]>("/api/me/appeals", { signal }),
  submitAppeal: (input: AppealInput) => api.post<AppealViewModel>("/api/appeals", input),
};

/**
 * Account lifecycle endpoints. These are unauthenticated flows (register /
 * reset / verify are rate-limited but carry no session), so they are marked
 * anonymous to keep a stale bearer token off the wire.
 */
export const authApi = {
  register: (email: string) =>
    api.post<RegisterStartResult>("/api/auth/register", { email }, { anonymous: true }),
  verify: (input: { email: string; code: string; challengeId?: string }) =>
    api.post<VerifyEmailResult>("/api/auth/verify", input, { anonymous: true }),
  registerComplete: (input: {
    challengeId: string;
    password: string;
    handle: string;
    nickname: string;
    proofToken?: string;
  }) =>
    api.post<RegisterCompleteResult>("/api/auth/register/complete", input, { anonymous: true }),
  reset: (input: {
    action: "request" | "confirm";
    email: string;
    code?: string;
    password?: string;
  }) => api.post<PasswordResetResult>("/api/auth/reset", input, { anonymous: true }),
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    api.post<{ changed: boolean }>("/api/auth/change-password", input),
  resend: (input: { email: string; challengeId?: string }) =>
    api.post<{ accepted?: boolean; testCode?: string }>("/api/auth/resend", input, {
      anonymous: true,
    }),
};

export type FeedMode = "recommended" | "latest" | "following";

export const feedApi = {
  /**
   * The feed returns raw post rows; the projection to the rendered card shape
   * mirrors the web client's `server-feed-normalizer`. Doing it here keeps every
   * screen working with `ContentViewModel` and its real `contentId`.
   */
  page: async (params: {
    mode: FeedMode;
    type?: string | null;
    cursor?: string | null;
    limit?: number;
  }): Promise<FeedPage> => {
    const page = await api.get<ServerFeedPage>("/api/feed", {
      query: {
        mode: params.mode,
        type: params.type ?? undefined,
        cursor: params.cursor ?? undefined,
        limit: params.limit ?? 20,
      },
    });
    return {
      items: (page.items ?? []).map(toContentViewModel),
      nextCursor: page.nextCursor ?? null,
      sessionId: page.sessionId ?? null,
    };
  },
};

export type PostType =
  | "daily"
  | "circle"
  | "market"
  | "errand"
  | "skills"
  | "buddy"
  | "lost"
  | "treehole";

export const postsApi = {
  detail: async (id: string) => toContentViewModel(await api.get<ServerFeedItem>(`/api/posts/${id}`)),
  /**
   * Create a post. `title` is required by the server; when the user leaves it
   * empty the composer derives one from the body so the app can present a
   * single-body-field composer without violating the contract.
   */
  create: (body: {
    type: PostType;
    title: string;
    summary?: string;
    body: string;
    circleId?: string | null;
    mediaIds?: string[];
    tags?: string[];
    visibility?: "public" | "followers" | "private";
    commentPermission?: "everyone" | "contacts" | "off";
    /** F05: how the author labels the content (original / repost / AI). */
    contentDisclosure?: "original" | "repost" | "ai_assisted" | "ai_generated";
    /** Required by the server when `contentDisclosure === "repost"`. */
    sourceNote?: string;
    /** Typed extra payload for market / buddy / lost / errand feature posts. */
    featureData?: Record<string, unknown>;
    /** Anonymous authorship (treehole-style). */
    anonymous?: boolean;
  }) => api.post<{ id: string; auditStatus?: "pending" | "approved" | "rejected" | "hidden" }>("/api/posts", body),
  /**
   * Edit an existing post (PATCH /api/posts/:id). Every field is optional; the
   * server applies a content-edit lock policy (workflows freeze key fields) and
   * returns the re-normalised post. `mediaIds` replaces the whole media set when
   * supplied; `coverMediaId` must be a member of that set. The post's circle and
   * type are immutable via this endpoint.
   */
  update: async (
    id: string,
    body: {
      title?: string;
      summary?: string;
      body?: string;
      tags?: string[];
      visibility?: "public" | "followers" | "private";
      commentPermission?: "everyone" | "contacts" | "off";
      coverMediaId?: string | null;
      mediaIds?: string[];
      featureData?: Record<string, unknown>;
    },
  ) => toContentViewModel(await api.patch<ServerFeedItem>(`/api/posts/${id}`, body)),
  /** Toggle like. Server field is `active`; response returns the new count as `total`. */
  like: (id: string, active: boolean) =>
    api.post<{ liked: boolean; total: number }>(`/api/posts/${id}/like`, { active }),
  save: (id: string, active: boolean) =>
    api.post<{ saved: boolean; total: number }>(`/api/posts/${id}/save`, { active }),
  remove: (id: string) => api.delete<{ id: string }>(`/api/posts/${id}`),
};

export const commentsApi = {
  list: async (postId: string) =>
    (await api.get<ServerComment[]>(`/api/posts/${postId}/comments`)).map(toCommentViewModel),
  /**
   * Post a comment through the idempotent route. `idempotencyKey` must stay
   * stable across retries of the same intent, and `expectedAccountId` pins the
   * submission to the account that composed it so a retry after a re-login
   * fails loudly instead of posting as someone else.
   */
  create: async (
    postId: string,
    input: {
      body?: string;
      /** Root comment id to attach a reply to. */
      parentId?: string | null;
      /** Specific comment being replied to (drives the reply notification). */
      replyToCommentId?: string | null;
      mediaId?: string | null;
      idempotencyKey: string;
      expectedAccountId: string;
    },
  ) =>
    toCommentViewModel(
      await api.post<ServerComment>(
        `/api/posts/${postId}/comments/idempotent`,
        input,
      ),
    ),
  like: (postId: string, commentId: string, active: boolean) =>
    api.post<{ liked: boolean; total: number }>(
      `/api/posts/${postId}/comments/${commentId}/like`,
      { active },
    ),
  remove: (postId: string, commentId: string) =>
    api.delete<{ id: string }>(`/api/posts/${postId}/comments/${commentId}`),
};

export type { CircleMember } from "./types";

export type CircleCreationEligibility = {
  canCreate: boolean;
  featureEnabled: boolean;
  reason: string;
  ownedCount: number;
  maxOwned: number;
  requiredBadges: { key: string; name: string; earned: boolean }[];
};

export const circlesApi = {
  list: () => api.get<CircleViewModel[]>("/api/circles"),
  hub: () => api.get<Record<string, number>>("/api/circles/hub"),
  eligibility: () => api.get<CircleCreationEligibility>("/api/circles/eligibility"),
  create: (input: { name: string; slug: string; description: string; category: string }) =>
    api.post<{ slug: string; id?: string }>("/api/circles", input),
  detail: async (slug: string, signal?: AbortSignal) => toCircleViewModel(await api.get<CircleViewModel>(`/api/circles/${slug}`, { query: { view: "summary" }, signal })),
  members: (slug: string, cursor?: string | null, signal?: AbortSignal) =>
    api.get<CircleMemberPage>(`/api/circles/${slug}/members`, { query: { limit: 20, cursor: cursor ?? undefined }, signal }),
  /** Membership lives on the circle resource itself: POST joins, DELETE leaves. */
  join: async (slug: string) => ({ joined: confirmCircleMembership(await api.post<{ joined: boolean }>(`/api/circles/${slug}`, {}), true) }),
  leave: async (slug: string) => ({ joined: confirmCircleMembership(await api.delete<{ joined: boolean }>(`/api/circles/${slug}`), false) }),
  update: (slug: string, input: { name?: string; description?: string }) =>
    api.patch<Pick<CircleViewModel, "id" | "slug" | "name" | "description" | "avatarUrl" | "lifecycleStatus">>(`/api/circles/${slug}`, input),
  listMembers: (slug: string) =>
    api.get<CircleMember[]>(`/api/circles/${slug}/members`),
  removeMember: (slug: string, userId: string) =>
    api.patch<{ userId: string }>(`/api/circles/${slug}/members`, { action: "remove", userId }),
  setAdmin: (slug: string, userId: string, enabled: boolean) =>
    api.patch<{ userId: string; role: string }>(`/api/circles/${slug}/members`, { action: "set_admin", userId, enabled }),
  dissolve: (slug: string, reason: string) =>
    api.post<{ id: string; lifecycleStatus: string }>(`/api/circles/${slug}/lifecycle`, buildCircleArchiveInput(reason, `app-circle-archive-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)),
  posts: async (slug: string, cursor?: string | null, signal?: AbortSignal): Promise<CirclePostPage> => {
    const page = await api.get<ServerCirclePostPage>(`/api/circles/${slug}/posts`, {
      query: { limit: 20, cursor: cursor ?? undefined },
      signal,
    });
    return {
      items: (page.items ?? []).map(toContentViewModel),
      nextCursor: page.nextCursor ?? null,
      pinnedItems: (page.pinnedItems ?? []).map(toContentViewModel),
      pinnedPostIds: page.pinnedPostIds ?? [],
    };
  },
};

export type ActivityPhase =
  | "draft"
  | "pending_review"
  | "rejected"
  | "cancelled"
  | "archived"
  | "signup_open"
  | "signup_closed"
  | "ongoing"
  | "ended"
  | "completed";

export type ActivityCategory =
  | "sports"
  | "music"
  | "study"
  | "volunteer"
  | "career"
  | "social"
  | "other";

/** 活动列表卡片：`phase` 由服务端按时间派生，App 不再自己算报名状态。 */
export type ActivityListItem = {
  id: string;
  title: string;
  summary: string;
  category: ActivityCategory;
  mode: "offline" | "online" | "hybrid";
  locationName: string;
  startAt: string;
  endAt: string;
  capacity: number | null;
  status: string;
  phase: ActivityPhase;
  signupCount: number;
  viewerStatus: string | null;
};

export type ActivityDetail = {
  activity: ActivityListItem & {
    body: string;
    visibility: string;
    requireVerified: boolean;
    waitlistEnabled: boolean;
    organizerUserId: string;
    moderationRiskLevel: "LOW" | "MEDIUM" | "HIGH" | null;
    moderationVisibility: "public" | "limited" | "held" | "removed" | null;
  };
  organizer: { userId: string; nickname: string; handle: string } | null;
  signupCount: number;
  waitlistCount: number;
  viewerSignup: { status: string; waitlistPosition: number | null; note: string | null } | null;
  canManage: boolean;
  canSignup: boolean;
  updates: Array<{ id: string; kind: string; body: string; createdAt: string }>;
  locationDetail: string | null;
  phase: ActivityPhase;
};

export const activitiesApi = {
  list: (input?: { filter?: "upcoming" | "mine" | "organized"; category?: ActivityCategory; limit?: number; cursor?: string | null; signal?: AbortSignal }) =>
    api.get<{ items: ActivityListItem[]; nextCursor: string | null }>("/api/activities", {
      query: {
        filter: input?.filter ?? "upcoming",
        category: input?.category,
        limit: input?.limit ?? 20,
        cursor: input?.cursor ?? undefined,
      },
      signal: input?.signal,
    }),
  detail: (id: string, signal?: AbortSignal) => api.get<ActivityDetail>(`/api/activities/${id}`, { signal }),
  signup: (id: string, input?: { note?: string; idempotencyKey?: string }) =>
    api.post<{ signup: { status: string; waitlistPosition: number | null }; promoted: { userId: string } | null }>(`/api/activities/${id}/signup`, input ?? {}),
  cancelSignup: (id: string) => api.delete<{ signup: { status: string } }>(`/api/activities/${id}/signup`),
  checkIn: (id: string, userId: string) => api.post<{ signup: { status: string } }>(`/api/activities/${id}/check-in`, { userId }),
  roster: (id: string) =>
    api.get<{ items: Array<{ userId: string; nickname: string | null; status: string }> }>(
      `/api/activities/${id}/roster`,
    ),
  // Organizer-only actions (aligned with the web activity detail page).
  postUpdate: (id: string, body: string, kind: "change" | "reminder" | "cancel" | "recap" = "reminder") =>
    api.post<{ update: { id: string; body: string; createdAt: string } }>(`/api/activities/${id}/updates`, {
      body,
      kind,
    }),
  cancel: (id: string, reason: string) =>
    api.delete<{ activity: { id: string; status: string } }>(`/api/activities/${id}`, { reason }),
};

export const notificationsApi = {
  list: async (cursor?: string | null, signal?: AbortSignal): Promise<NotificationPage> => {
    const page = await api.get<import("./types").ServerNotificationPage>("/api/notifications", {
      query: { cursor: cursor ?? undefined, limit: 30 },
      signal,
    });
    return { ...page, items: page.items.map(item => ({ ...item, category: messageNotificationCategory(item.category), actor: messageNotificationActor(item.actor) })) };
  },
  /** Mark one notification, or all of them, as read. */
  markRead: (input: { id?: string; all?: boolean }) =>
    api.post<import("./types").NotificationReadAck>("/api/notifications", input),
};

export const conversationsApi = {
  list: (signal?: AbortSignal) => api.get<ConversationViewModel[]>("/api/conversations", { signal }),
  listArchived: (signal?: AbortSignal) => api.get<ConversationViewModel[]>("/api/conversations?archived=1", { signal }),
  updateSettings: async (input: import("./types").ConversationSettingsInput) =>
    confirmConversationSettings(input, await api.patch<import("./types").ConversationSettingsAck>("/api/conversations", input)),
  messages: async (id: string, beforeCursor?: string | null, signal?: AbortSignal): Promise<MessagePage> => {
    const page = await api.get<Omit<MessagePage, "items"> & { items: ServerMessage[] }>(`/api/conversations/${id}/messages`, {
      query: { before: beforeCursor ?? undefined, limit: 40 },
      signal,
    });
    return { ...page, items: page.items.map(toMessageViewModel) };
  },
  send: async (id: string, body: string, input?: { mediaIds?: string[]; replyToMessageId?: string; idempotencyKey?: string }): Promise<MessageViewModel> =>
    toMessageViewModel(await api.post<ServerMessage>(`/api/conversations/${id}/messages`, {
      body,
      mediaIds: input?.mediaIds ?? [],
      replyToMessageId: input?.replyToMessageId ?? null,
      ...(input?.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    })),
  markRead: async (id: string, messageId?: string) => confirmConversationRead(await api.post<{ read: boolean }>(`/api/conversations/${id}/read`, messageId ? { messageId } : {})),
  /** 抖音式输入状态心跳：服务端 6s TTL，停止输入时主动清除。 */
  typing: (id: string, active: boolean) => api.post<{ typing: boolean }>(`/api/conversations/${id}/typing`, { active }),
  createDirect: (targetUserId: string) =>
    api.post<{ id: string; existing: boolean; requestStatus: "accepted" | "pending" | "rejected" }>(
      "/api/conversations",
      { targetUserId },
    ),
  start: (targetUserId: string) =>
    api.post<{ id: string; existing: boolean; requestStatus: string }>(
      "/api/conversations",
      { targetUserId },
    ),
  /** Accept or decline an incoming message request. */
  request: async (id: string, action: "accept" | "reject", actingAccountId?: string | null) =>
    confirmConversationRequest(id, action, await api.patch<import("./types").ConversationRequestAck>(
      `/api/conversations/${id}/request`, { action, ...(actingAccountId ? { actingAccountId } : {}) },
    )),
  /** Toggle an emoji reaction on a message. */
  react: (id: string, messageId: string, emoji: string) =>
    api.post<{ messageId: string; emoji: string; reacted: boolean; count: number }>(
      `/api/conversations/${id}/messages/${messageId}/reactions`,
      { emoji },
    ),
  /** Delete the caller's own message from the conversation. */
  remove: (id: string, messageId: string) =>
    api.delete<{ id: string; deletedAt: string }>(`/api/conversations/${id}/messages/${messageId}`),
  /** Recall the caller's own message (server enforces a 2-minute window). */
  recall: (id: string, messageId: string) =>
    api.post<{ id: string; recalledAt: string }>(
      `/api/conversations/${id}/messages/${messageId}/recall`,
      {},
    ),
};

export const profilesApi = {
  detail: async (id: string) => toProfileViewModel(await api.get<ServerProfile>(`/api/profiles/${id}`)),
  posts: async (id: string, cursor?: string | null): Promise<FeedPage> => {
    const raw = await api.get<ServerFeedPage | ServerFeedItem[]>(`/api/profiles/${id}/posts`, {
      query: { cursor: cursor ?? undefined },
    });
    // Profile timelines return a bare post array (not a paginated { items }).
    const list: ServerFeedItem[] = Array.isArray(raw) ? raw : (raw.items ?? []);
    const nextCursor = Array.isArray(raw) ? null : (raw.nextCursor ?? null);
    const sessionId = Array.isArray(raw) ? null : (raw.sessionId ?? null);
    return {
      items: list.map(toContentViewModel),
      nextCursor,
      sessionId,
    };
  },
  /** Server accepts `action: "follow" | "unfollow"`. */
  follow: (id: string, action: "follow" | "unfollow") =>
    api.post<{ following: boolean }>(`/api/profiles/${id}/follow`, { action }),
  block: (id: string, action: "block" | "unblock") =>
    api.post<{ blocked: boolean }>(`/api/profiles/${id}/block`, { action }),
  /** Followers / following list for a profile. */
  relationships: (id: string, type: "followers" | "following") =>
    api.get<RelationshipsPage>(`/api/profiles/${id}/relationships`, { query: { type } }),
  /** Public badge cabinet for another user's profile (read-only). */
  badges: (id: string) =>
    api.get<PublicBadgesResponse>(`/api/profiles/${id}/badges`),
};

export const meApi = {
  profile: async () => toProfileViewModel(await api.get<ServerProfile>("/api/me/profile")),
  updateProfile: async (body: ProfileUpdatePayload) =>
    toProfileViewModel(await api.patch<ServerProfile>("/api/me/profile", body)),
  posts: async (cursor?: string | null): Promise<FeedPage> => {
    const raw = await api.get<ServerFeedPage | ServerFeedItem[]>("/api/me/posts", {
      query: { cursor: cursor ?? undefined },
    });
    // /api/me/posts returns a bare post array (not a paginated { items }).
    const list: ServerFeedItem[] = Array.isArray(raw) ? raw : (raw.items ?? []);
    const nextCursor = Array.isArray(raw) ? null : (raw.nextCursor ?? null);
    const sessionId = Array.isArray(raw) ? null : (raw.sessionId ?? null);
    return {
      items: list.map(toContentViewModel),
      nextCursor,
      sessionId,
    };
  },
  preferences: () => api.get<Record<string, unknown>>("/api/me/preferences"),
  updatePreferences: (body: Record<string, unknown>) =>
    api.patch<Record<string, unknown>>("/api/me/preferences", body),
  /** Lightweight unread counts for the Messages tab badge. */
  unread: () => api.get<UnreadSummary>("/api/me/unread"),
  management: () => api.get<ManagementContextViewModel>("/api/me/management"),
};

export const searchApi = {
  /**
   * Search across posts, users and circles. `type` accepts "post" | "user" |
   * "circle" | feature types; "all" searches everything at once.
   */
  search: (params: { q: string; type?: string | null; cursor?: string | null; limit?: number }) =>
    api.get<SearchPage>("/api/search", {
      query: {
        q: params.q,
        type: params.type ?? "all",
        cursor: params.cursor ?? undefined,
        limit: params.limit ?? 30,
      },
    }),
};

export const reportsApi = {
  /** File a moderation report. The server dedupes via the idempotency key. */
  create: (input: {
    targetType: ReportTargetType;
    targetId: string;
    reason: string;
    detail?: string;
  }) =>
    api.post<{ id: string }>("/api/reports", {
      ...input,
      idempotencyKey: `app-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    }),
};

export const blocksApi = {
  list: () => api.get<BlockedUser[]>("/api/me/blocks"),
  remove: (userId: string) =>
    api.delete<{ userId: string }>("/api/me/blocks", { userId }),
};

export const collectionApi = {
  /** The user's saved and liked posts. Both endpoints return the same raw
   *  `ServerFeedItem` rows as `/api/feed`, so they pass through the identical
   *  normaliser and render with the same card shape. */
  saved: async () =>
    (await api.get<ServerFeedItem[]>("/api/me/saved")).map(toContentViewModel),
  liked: async () =>
    (await api.get<ServerFeedItem[]>("/api/me/liked")).map(toContentViewModel),
};

export const mediaApi = {
  /** Step 1: reserve an asset and get a presigned PUT target. */
  requestUpload: (input: {
    mimeType: string;
    byteSize: number;
    purpose: "post" | "comment" | "message" | "avatar" | "cover" | "circle-avatar" | "verification";
    extension: "jpg" | "jpeg" | "png" | "webp" | "gif";
  }) => api.post<MediaUploadTicket>("/api/media/upload-url", input),

  /** Step 2: stream the bytes straight to object storage. */
  async uploadBinary(
    ticket: MediaUploadTicket,
    bytes: ArrayBuffer,
    mimeType: string,
    options: { timeoutMs?: number; signal?: AbortSignal } = {},
  ) {
    const { timeoutMs = 120_000, signal } = options;
    if (signal?.aborted) {
      const error = new Error("上传已取消。");
      error.name = "AbortError";
      throw error;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener("abort", onExternalAbort);
    let response: Response;
    try {
      response = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": mimeType, ...(ticket.headers ?? {}) },
        body: bytes,
        signal: controller.signal,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new NetworkError();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
    }
    if (!response.ok) {
      throw new Error(`图片上传失败（${response.status}）。`);
    }
  },

  /** Step 3: confirm the object so the server can scan and publish it. */
  complete: (input: { mediaId: string; width?: number; height?: number }) =>
    api.post<{ id: string; publicUrl?: string | null; status?: string }>(
      "/api/media/complete",
      input,
    ),
};

/* ------------------------------------------------------- Growth & identity */

export const growthApi = {
  badges: () => api.get<BadgesResponse>("/api/me/badges"),
  growth: () => api.get<GrowthResponse>("/api/me/growth"),
  missions: () => api.get<MissionsResponse>("/api/me/missions"),
  verifications: () => api.get<VerificationRequest[]>("/api/me/verifications"),
  submit: (input: { type?: string; evidenceType: string; mediaIds: string[]; privacyAccepted: true }) =>
    api.post<VerificationRequest>("/api/verifications", input),
  submitChsi: (input: { code: string }) =>
    api.post<ChsiSubmitResult>("/api/verifications/chsi", input),
  sendCampusEmail: (input: { email: string }) =>
    api.post<{ challengeId?: string; testCode?: string }>("/api/verifications/campus-email", input),
  verifyCampusEmail: (input: { email: string; code: string; challengeId?: string }) =>
    api.post<VerificationRequest>("/api/verifications/campus-email/verify", input),
  /**
   * Save the 3-slot showcase cabinet (slot 1 = primary badge).
   * Server: PATCH /api/me/badges/showcase, batch payload { slots: [...] }.
   */
  saveShowcase: (slots: ShowcaseSlotInput[]) =>
    api.patch<{ updated: boolean }>("/api/me/badges/showcase", { slots }),
};

export const tasksApi = {
  /** Collaboration tasks (errand / lost / buddy handoffs) needing the viewer. */
  list: (postId?: string) => loadWorkflowPages(cursor => api.get<TasksResponse & { nextCursor: string | null }>("/api/me/tasks", { query: { postId, cursor, limit: 50 } })),
  page: (cursor?: string, signal?: AbortSignal) => api.get<TasksResponse & { nextCursor: string | null }>("/api/me/tasks", { query: { cursor, limit: 30 }, signal }),
};

export const analyticsApi = {
  creator: () => api.get<CreatorAnalytics>("/api/me/analytics"),
};

export const draftsApi = {
  list: () => api.get<DraftView[]>("/api/me/drafts"),
  /**
   * Persist a draft to the server (W11: the write surface now exists).
   * `mediaIds` must reference already-uploaded media; text-only drafts pass [].
   * When `clientDraftId` is supplied the server upserts by legacyId, so repeated
   * saves of the same local draft do not create duplicates.
   */
  save: (input: {
    type: string;
    title: string;
    body: string;
    summary?: string;
    mediaIds?: string[];
    tags?: string[];
    circleId?: string | null;
    clientDraftId?: string;
  }) =>
    api.post<DraftView>("/api/me/drafts", {
      type: input.type,
      title: input.title,
      body: input.body,
      summary: input.summary,
      mediaIds: input.mediaIds ?? [],
      tags: input.tags ?? [],
      circleId: input.circleId ?? null,
      clientDraftId: input.clientDraftId,
    }),
  update: (id: string, input: Record<string, unknown>) =>
    api.patch<DraftView>(`/api/me/drafts/${id}`, input),
  remove: (id: string) => api.delete<{ id: string }>(`/api/me/drafts/${id}`),
};

export const announcementsApi = {
  /** Active announcements; the server filters by audience and placement. */
  list: (placement?: string) =>
    api.get<AnnouncementsResponse>("/api/announcements", {
      query: placement ? { placement } : undefined,
    }),
};

/** Platform-wide runtime mode (normal / read_only / maintenance), F17. */
export const runtimeApi = {
  get: () => api.get<PlatformRuntimeState>("/api/app/runtime"),
};

export type FeedbackCategory = "bug" | "ux" | "suggestion" | "content" | "other";

export const feedbackApi = {
  create: (input: {
    category: FeedbackCategory;
    body: string;
    path?: string | null;
    context?: { platform?: string; viewport?: string; language?: string };
  }) => api.post<{ id?: string; ok?: boolean }>("/api/feedback", input),
};

/* ------------------------------------------------- Workflows (搭子/协作) */

/**
 * A collaboration workflow row as returned by /api/workflows. The server models
 * a workflow as a 1:1 hand-off between the post owner (ownerId) and the viewer
 * (participantId), plus an optional direct conversation for "小队沟通".
 */
export type WorkflowSummary = WorkflowApiItem;

export const workflowsApi = {
  detail: (id: string) => api.get<WorkflowApiDetail>(`/api/workflows/${id}`),
  list: (postId?: string) => tasksApi.list(postId),
  /** Active workflow for the current viewer on a given post, or null. */
  activeForPost: (postId: string) =>
    api.get<WorkflowSummary | null>("/api/workflows", { query: { postId } }),
  /** Start a collaboration (e.g. join a buddy post / take an errand). */
  create: (input: {
    postId: string;
    type: "market" | "errand" | "skills" | "buddy" | "lost";
    details?: {
      preferredTime?: string;
      note?: string;
      lostKind?: "claim" | "clue";
      verification?: string;
    };
  }) =>
    api.post<{ id: string }>("/api/workflows", {
      ...input,
      idempotencyKey: `app-wf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    }),
  /** Act on a workflow (accept / handoff / leave / cancel / confirm ...). */
  act: (
    id: string,
    action: WorkflowActionName,
    reason?: string,
  ) =>
    api.post<{ id: string }>(
      `/api/workflows/${id}/actions`,
      {
        action,
        reason,
        idempotencyKey: `app-wfact-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      },
    ),
};

/* ------------------------------------------------- Network (同学校络) */

export type NetworkPerson = {
  userId: string;
  handle: string;
  nickname: string;
  initials: string;
  bio: string | null;
  college: string | null;
  major: string | null;
  year: number | null;
  campusVerified: boolean;
  reason?: string;
  reasonKey?: string;
  metric?: number;
  stats?: { posts: number; followers: number };
  viewer?: { following: boolean };
};

export const networkApi = {
  /** People the viewer already follows / has chatted with (同校人脉). */
  contacts: () => api.get<unknown>("/api/network/contacts"),
  /** Suggested classmates (同学推荐) by college / major / year. */
  recommendations: () =>
    api.get<{ items: NetworkPerson[] } | { recommendations: NetworkPerson[] }>(
      "/api/network/recommendations",
    ),
};

/* ------------------------------------------------- 收藏专辑 */

export type CollectionFolder = {
  id: string;
  name: string;
  count: number;
  postIds?: string[];
};

type CollectionFolderList = { items: CollectionFolder[] };

const foldersList = <T,>(p: Promise<T>): Promise<CollectionFolder[]> =>
  p.then((r) => ((r as unknown as CollectionFolderList)?.items ?? []));

export const collectionFoldersApi = {
  list: () =>
    foldersList(api.get<CollectionFolderList>("/api/me/collection-folders")),
  create: (name: string) =>
    foldersList(
      api.post<CollectionFolderList>("/api/me/collection-folders", { action: "create", name }),
    ),
  rename: (folderId: string, name: string) =>
    foldersList(
      api.post<CollectionFolderList>("/api/me/collection-folders", {
        action: "rename",
        folderId,
        name,
      }),
    ),
  remove: (folderId: string) =>
    foldersList(
      api.post<CollectionFolderList>("/api/me/collection-folders", {
        action: "delete",
        folderId,
      }),
    ),
  assign: (folderId: string, postId: string, assigned: boolean) =>
    foldersList(
      api.post<CollectionFolderList>("/api/me/collection-folders", {
        action: "assign",
        folderId,
        postId,
        assigned,
      }),
    ),
};

export const dataRequestsApi = {
  status: () => api.get<AccountDataStatus>("/api/me/data-requests"),
  requestDeletion: (input: DeletionInput) =>
    api.post<{ id: string; status: DeletionStatus; dueAt?: string }>("/api/me/data-requests/deletion", input),
  requestExport: (input: { idempotencyKey: string }) =>
    api.post<{ id: string; status: ExportStatus }>("/api/me/data-requests/exports", input),
  downloadExport: (id: string) =>
    api.get<AccountDataExport>(`/api/me/data-requests/exports/${encodeURIComponent(id)}`),
};
