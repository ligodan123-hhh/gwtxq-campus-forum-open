import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { circleMemberPermissionError, circleMembersPermissionDenied } from "@/api/normalize";
import type { ApiError } from "@/api/envelope";
import { conversationUnreadCleared, privateMessageAccessDenied } from "@/lib/message-integrity";

import {
  analyticsApi,
  announcementsApi,
  blocksApi,
  circlesApi,
  collectionApi,
  commentsApi,
  conversationsApi,
  draftsApi,
  feedApi,
  growthApi,
  meApi,
  networkApi,
  notificationsApi,
  postsApi,
  profilesApi,
  reportsApi,
  searchApi,
  tasksApi,
  type FeedMode,
} from "@/api/endpoints";
import type { CircleViewModel, FeedPage, MessagePage, PostCommentViewModel, PrivacyPreferences, ShowcaseSlotInput } from "@/api/types";

/**
 * Query key factory.
 *
 * Centralising keys keeps invalidation correct as the app grows: a mutation
 * that changes a post only needs to invalidate the post's key and the feed
 * roots, rather than guessing at ad-hoc strings.
 */
export const queryKeys = {
  session: ["session"] as const,
  feed: (mode: FeedMode, type?: string | null) => ["feed", mode, type ?? "all"] as const,
  post: (id: string) => ["post", id] as const,
  comments: (postId: string) => ["comments", postId] as const,
  circles: ["circles"] as const,
  circle: (slug: string) => ["circle", slug] as const,
  circlePosts: (slug: string) => ["circle-posts", slug] as const,
  circleMembers: (slug: string) => ["circle-members", slug] as const,
  circleMembersPermission: (slug: string) => ["circle-members-permission", slug] as const,
  notifications: ["notifications"] as const,
  conversations: ["conversations"] as const,
  messages: (id: string) => ["messages", id] as const,
  profile: (id: string) => ["profile", id] as const,
  profilePosts: (id: string) => ["profile-posts", id] as const,
  me: ["me"] as const,
  myPosts: ["me", "posts"] as const,
  preferences: ["preferences"] as const,
  blocks: ["blocks"] as const,
};

/* ------------------------------------------------------------------ feed --- */

export function useFeed(mode: FeedMode, type?: string | null) {
  return useInfiniteQuery({
    queryKey: queryKeys.feed(mode, type),
    queryFn: ({ pageParam }) =>
      feedApi.page({ mode, type, cursor: pageParam as string | null, limit: 20 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: FeedPage) => last.nextCursor,
    // Keep the feed warm so returning from a detail screen is instant and the
    // scroll position the user left behind is still backed by data.
    staleTime: 60_000,
  });
}

/** Bounded time pages and the authoritative first-page pins. */
export function useCirclePosts(slug: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.circlePosts(slug),
    queryFn: ({ pageParam, signal }) => circlesApi.posts(slug, pageParam as string | null, signal),
    initialPageParam: null as string | null,
    getNextPageParam: last => last.nextCursor,
    staleTime: 60_000,
    enabled: Boolean(slug),
    retry: false,
  });
}

export function usePost(id: string) {
  return useQuery({
    queryKey: queryKeys.post(id),
    queryFn: () => postsApi.detail(id),
    enabled: Boolean(id),
  });
}

export function useComments(postId: string) {
  return useQuery({
    queryKey: queryKeys.comments(postId),
    queryFn: () => commentsApi.list(postId),
    enabled: Boolean(postId),
  });
}

/* -------------------------------------------------------------- mutations --- */

/** Applies a partial patch to every cached copy of a post, then the feed lists. */
function patchCachedPost(
  client: QueryClient,
  postId: string,
  patch: (current: Record<string, unknown>) => Record<string, unknown>,
) {
  client.setQueryData(queryKeys.post(postId), (current: unknown) =>
    current ? patch(current as Record<string, unknown>) : current,
  );
}

export function useToggleLike(postId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (active: boolean) => postsApi.like(postId, active),
    // Optimistic: the heart must react on tap, not after a round trip.
    onMutate: async (active) => {
      await client.cancelQueries({ queryKey: queryKeys.post(postId) });
      const previous = client.getQueryData(queryKeys.post(postId));
      patchCachedPost(client, postId, (current) => {
        const interaction = (current.interaction ?? {}) as Record<string, number | boolean>;
        return {
          ...current,
          interaction: {
            ...interaction,
            liked: active,
            likeCount: Math.max(0, Number(interaction.likeCount ?? 0) + (active ? 1 : -1)),
          },
        };
      });
      return { previous };
    },
    onError: (_error, _active, context) => {
      if (context?.previous) client.setQueryData(queryKeys.post(postId), context.previous);
    },
    onSettled: () => {
      client.invalidateQueries({ queryKey: queryKeys.post(postId) });
    },
  });
}

export function useToggleSave(postId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (active: boolean) => postsApi.save(postId, active),
    onMutate: async (active) => {
      await client.cancelQueries({ queryKey: queryKeys.post(postId) });
      const previous = client.getQueryData(queryKeys.post(postId));
      patchCachedPost(client, postId, (current) => {
        const interaction = (current.interaction ?? {}) as Record<string, number | boolean>;
        return {
          ...current,
          interaction: {
            ...interaction,
            saved: active,
            saveCount: Math.max(0, Number(interaction.saveCount ?? 0) + (active ? 1 : -1)),
          },
        };
      });
      return { previous };
    },
    onError: (_error, _active, context) => {
      if (context?.previous) client.setQueryData(queryKeys.post(postId), context.previous);
    },
    onSettled: () => {
      client.invalidateQueries({ queryKey: queryKeys.post(postId) });
    },
  });
}

export function useCreateComment(postId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; mediaId?: string | null; parentId?: string | null; replyToCommentId?: string | null; idempotencyKey: string; expectedAccountId: string; assertSession?: () => void }) => {
      const { assertSession, ...body } = input;
      assertSession?.();
      return commentsApi.create(postId, body);
    },
    onSuccess: (_data, input) => {
      // Hook-level callbacks survive unmount/reset; never refresh another
      // account or post after an old request settles.
      try { input.assertSession?.(); } catch { return; }
      client.invalidateQueries({ queryKey: queryKeys.comments(postId) });
      // The comment count shown on the post and in the feed must follow.
      client.invalidateQueries({ queryKey: queryKeys.post(postId) });
      client.invalidateQueries({ queryKey: ["feed"] });
    },
  });
}

export function useCreatePost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof postsApi.create>[0] & { assertSession?: () => void }) => {
      const { assertSession, ...body } = input;
      assertSession?.();
      return postsApi.create(body);
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["feed"] });
      client.invalidateQueries({ queryKey: queryKeys.myPosts });
      client.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}

export function useDeletePost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (postId: string) => postsApi.remove(postId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["feed"] });
      client.invalidateQueries({ queryKey: queryKeys.myPosts });
      client.invalidateQueries({ queryKey: ["profile-posts"] });
      client.invalidateQueries({ queryKey: ["circle-posts"] });
      client.invalidateQueries({ queryKey: ["collections"] });
      client.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}

/** F04: authors can delete their own comment; the count must follow on both lists. */
export function useDeleteComment(postId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => commentsApi.remove(postId, commentId),
    onSuccess: (_, commentId) => {
      client.setQueryData<PostCommentViewModel[]>(queryKeys.comments(postId), (current) =>
        current?.filter((entry) => entry.id !== commentId && entry.parentId !== commentId),
      );
      client.invalidateQueries({ queryKey: queryKeys.comments(postId) });
      client.invalidateQueries({ queryKey: queryKeys.post(postId) });
      client.invalidateQueries({ queryKey: ["feed"] });
    },
  });
}

/**
 * In-place post edit (PATCH /api/posts/:id). Refreshes the post detail cache,
 * every feed surface and the owner's timelines so the composer can close and
 * land back on an updated screen.
 */
export function useUpdatePost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body, assertSession }: { id: string; body: Parameters<typeof postsApi.update>[1]; assertSession?: () => void }) => {
      assertSession?.();
      return postsApi.update(id, body);
    },
    onSuccess: (_data, { id }) => {
      client.invalidateQueries({ queryKey: queryKeys.post(id) });
      client.invalidateQueries({ queryKey: ["feed"] });
      client.invalidateQueries({ queryKey: queryKeys.myPosts });
      client.invalidateQueries({ queryKey: ["profile-posts"] });
      client.invalidateQueries({ queryKey: ["circle-posts"] });
    },
  });
}

/* --------------------------------------------------------------- circles --- */

export function useCircles() {
  return useQuery({
    queryKey: queryKeys.circles,
    queryFn: circlesApi.list,
    staleTime: 120_000,
  });
}

export function useCircleHub() {
  return useQuery({
    queryKey: ["circles", "hub"] as const,
    queryFn: circlesApi.hub,
    staleTime: 120_000,
  });
}

export function useCircle(slug: string) {
  return useQuery({
    queryKey: queryKeys.circle(slug),
    queryFn: ({ signal }) => circlesApi.detail(slug, signal),
    enabled: Boolean(slug),
  });
}

/** Circle member roster (W3 圈子详情成员 Tab). */
export function useCircleMembers(slug: string, permitted: boolean, visible = true) {
  const client = useQueryClient();
  const [permissionError, setPermissionError] = useState(() => client.getQueryData<ApiError>(queryKeys.circleMembersPermission(slug)) ?? circleMemberPermissionError(null, client.getQueryState(queryKeys.circleMembers(slug))?.error, false));
  useEffect(() => {
    if (permitted) return;
    setPermissionError(null);
    void client.cancelQueries({ queryKey: queryKeys.circleMembers(slug) });
    client.removeQueries({ queryKey: queryKeys.circleMembers(slug) });
    client.removeQueries({ queryKey: queryKeys.circleMembersPermission(slug) });
  }, [client, slug, permitted]);
  const cachedDenial = Boolean(client.getQueryData(queryKeys.circleMembersPermission(slug))) || circleMembersPermissionDenied(client.getQueryState(queryKeys.circleMembers(slug))?.error);
  const query = useInfiniteQuery({
    queryKey: queryKeys.circleMembers(slug),
    queryFn: ({ pageParam, signal }) => circlesApi.members(slug, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: last => last.nextCursor,
    enabled: Boolean(slug) && permitted && visible && !cachedDenial && !permissionError,
    staleTime: 30_000,
    retry: false,
  });
  useEffect(() => {
    setPermissionError(previous => circleMemberPermissionError(previous, query.error, query.isSuccess && !query.isFetching));
    if (query.isSuccess && !query.isFetching) client.removeQueries({ queryKey: queryKeys.circleMembersPermission(slug) });
  }, [client, slug, query.error, query.isSuccess, query.isFetching]);
  useEffect(() => {
    if (!circleMembersPermissionDenied(query.error)) return;
    client.setQueryData(queryKeys.circleMembersPermission(slug), query.error);
    void client.cancelQueries({ queryKey: queryKeys.circleMembers(slug) });
    client.removeQueries({ queryKey: queryKeys.circleMembers(slug) });
    void client.invalidateQueries({ queryKey: queryKeys.circle(slug) });
  }, [client, slug, query.error]);
  return { ...query, permissionError: permissionError ?? circleMemberPermissionError(null, query.error, false) };
}
export function useCircleMembership(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (joined: boolean) =>
      joined ? circlesApi.join(slug) : circlesApi.leave(slug),
    onSuccess: async (result) => {
      await client.cancelQueries({ queryKey: queryKeys.circleMembers(slug) });
      client.removeQueries({ queryKey: queryKeys.circleMembers(slug) });
      client.removeQueries({ queryKey: queryKeys.circleMembersPermission(slug) });
      await client.cancelQueries({ queryKey: queryKeys.circle(slug) });
      client.setQueryData<CircleViewModel>(queryKeys.circle(slug), (previous: CircleViewModel | undefined) => previous ? {
        ...previous,
        viewer: { ...previous.viewer, joined: result.joined, role: result.joined ? previous.viewer.role : null },
      } : previous);
      void client.invalidateQueries({ queryKey: queryKeys.circle(slug) });
      void client.invalidateQueries({ queryKey: queryKeys.circles });
      void client.invalidateQueries({ queryKey: queryKeys.circlePosts(slug) });
      void client.invalidateQueries({ queryKey: ["me"] });
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: queryKeys.circle(slug) });
    },
  });
}

/* ------------------------------------------------- notifications/messages --- */

type ConversationList = import("@/api/types").ConversationViewModel[];
type MessageUnreadSummary = import("@/api/types").UnreadSummary;
type NotificationPages = { pages: import("@/api/types").NotificationPage[]; pageParams: unknown[] };

async function clearDeniedInbox(client: QueryClient, error: unknown, currentKey: readonly string[]) {
  if (!privateMessageAccessDenied(error)) return;
  const full = (error as { status: number }).status === 401;
  const roots = full ? ["conversations", "notifications", "unread", "messages"] : currentKey[0] === "messages" ? ["conversations", "unread"] : ["unread", ...(currentKey[0] === "conversations" ? ["messages"] : [])];
  // Never cancel the query currently reporting denial; cancel competing
  // responses so they cannot restore a private snapshot after the purge.
  await client.cancelQueries({ predicate: query => roots.includes(String(query.queryKey[0])) && !(query.queryKey.length === currentKey.length && query.queryKey.every((part, index) => part === currentKey[index])) });
  if (full) {
    client.setQueryData(queryKeys.conversations, []);
    client.setQueryData(queryKeys.notifications, { pages: [], pageParams: [] });
    client.setQueryData(["unread"], { total: 0, chat: 0, dm: 0, group: 0, notifications: 0, notificationByCategory: { interactions: 0, announcements: 0, system: 0 } });
    client.removeQueries({ queryKey: ["messages"], predicate: query => query.queryKey[1] !== currentKey[1] || currentKey[0] !== "messages" });
  } else if (currentKey[0] === "messages") {
    const current = client.getQueryData<ConversationList>(queryKeys.conversations)?.find(row => row.id === currentKey[1]);
    client.setQueryData<ConversationList>(queryKeys.conversations, (previous: ConversationList | undefined) => previous?.filter(row => row.id !== currentKey[1]));
    client.setQueryData<MessageUnreadSummary>(["unread"], (previous: MessageUnreadSummary | undefined) => conversationUnreadCleared(previous, current));
  } else if (currentKey[0] === "conversations") {
    client.setQueryData(queryKeys.conversations, []);
    client.removeQueries({ queryKey: ["messages"] });
    client.setQueryData<MessageUnreadSummary>(["unread"], (previous: MessageUnreadSummary | undefined) => previous ? { ...previous, chat: 0, dm: 0, group: 0, total: previous.notifications } : previous);
  } else {
    client.setQueryData(queryKeys.notifications, { pages: [], pageParams: [] });
    client.setQueryData<MessageUnreadSummary>(["unread"], (previous: MessageUnreadSummary | undefined) => previous ? { ...previous, total: previous.chat, notifications: 0, notificationByCategory: { interactions: 0, announcements: 0, system: 0 } } : previous);
  }
  if (currentKey[0] === "messages") client.setQueryData(currentKey, { pages: [], pageParams: [] });
}

export function useNotifications(enabled = true) {
  const client = useQueryClient();
  return useInfiniteQuery({
    queryKey: queryKeys.notifications,
    queryFn: async ({ pageParam, signal }) => {
      try { return await notificationsApi.list(pageParam as string | null, signal); }
      catch (error) {
        await clearDeniedInbox(client, error, queryKeys.notifications);
        throw error;
      }
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
    enabled,
  });
}

export function useMarkNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: notificationsApi.markRead,
    onSuccess: async (ack, input) => {
      await client.cancelQueries({ queryKey: queryKeys.notifications });
      await client.cancelQueries({ queryKey: ["unread"] });
      const rows = client.getQueryData<NotificationPages>(queryKeys.notifications)?.pages.flatMap(page => page.items) ?? [];
      const readRow = rows.find(row => row.id === input.id && !row.readAt);
      client.setQueryData<NotificationPages>(queryKeys.notifications, (previous: NotificationPages | undefined) => previous ? {
        ...previous, pages: previous.pages.map(page => ({ ...page,
          items: page.items.map(row => input.all || row.id === input.id ? { ...row, readAt: ack.readAt } : row),
          unreadTotal: input.all ? 0 : Math.max(0, page.unreadTotal - (readRow ? 1 : 0)),
        })),
      } : previous);
      client.setQueryData<MessageUnreadSummary>(["unread"], (previous: MessageUnreadSummary | undefined) => {
        if (!previous) return previous;
        const count = input.all ? previous.notifications : readRow ? 1 : 0;
        const notificationByCategory = input.all ? { interactions: 0, announcements: 0, system: 0 } : { ...previous.notificationByCategory };
        if (!input.all && readRow) notificationByCategory[readRow.category] = Math.max(0, notificationByCategory[readRow.category] - 1);
        return { ...previous, total: Math.max(0, previous.total - count), notifications: Math.max(0, previous.notifications - count), notificationByCategory };
      });
      void client.invalidateQueries({ queryKey: queryKeys.notifications });
      void client.invalidateQueries({ queryKey: ["unread"] });
    },
  });
}

export function useConversations(enabled = true) {
  const client = useQueryClient();
  return useQuery({
    queryKey: queryKeys.conversations,
    queryFn: async ({ signal }) => {
      try { return await conversationsApi.list(signal); }
      catch (error) {
        await clearDeniedInbox(client, error, queryKeys.conversations);
        throw error;
      }
    },
    staleTime: 15_000,
    enabled,
  });
}

export function useArchivedConversations(enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.conversations, "archived"],
    queryFn: ({ signal }) => conversationsApi.listArchived(signal),
    staleTime: 15_000,
    enabled,
  });
}

export function useUpdateConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: conversationsApi.updateSettings,
    onSuccess: async ack => {
      await client.cancelQueries({ queryKey: queryKeys.conversations });
      await client.cancelQueries({ queryKey: ["unread"] });
      const current = client.getQueryData<import("@/api/types").ConversationViewModel[]>(queryKeys.conversations)?.find(row => row.id === ack.conversationId);
      client.setQueryData<ConversationList>(queryKeys.conversations, (previous: ConversationList | undefined) =>
        ack.archivedAt ? previous?.filter(row => row.id !== ack.conversationId) : previous?.map(row => row.id === ack.conversationId ? { ...row, pinned: ack.pinned, muted: ack.muted } : row));
      if (ack.archivedAt) client.setQueryData<MessageUnreadSummary>(["unread"], (previous: MessageUnreadSummary | undefined) => conversationUnreadCleared(previous, current));
      void client.invalidateQueries({ queryKey: queryKeys.conversations });
      void client.invalidateQueries({ queryKey: ["unread"] });
    },
  });
}

export function useConversationRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { conversationId: string; action: "accept" | "reject"; actingAccountId?: string | null }) => conversationsApi.request(input.conversationId, input.action, input.actingAccountId),
    onSuccess: async ack => {
      await client.cancelQueries({ queryKey: queryKeys.conversations });
      await client.cancelQueries({ queryKey: ["unread"] });
      const current = client.getQueryData<import("@/api/types").ConversationViewModel[]>(queryKeys.conversations)?.find(row => row.id === ack.id);
      client.setQueryData<ConversationList>(queryKeys.conversations, (previous: ConversationList | undefined) => ack.requestStatus === "rejected"
        ? previous?.filter(row => row.id !== ack.id)
        : previous?.map(row => row.id === ack.id ? { ...row, requestStatus: ack.requestStatus, requestDirection: "none" } : row));
      if (ack.requestStatus === "rejected") {
        client.removeQueries({ queryKey: queryKeys.messages(ack.id) });
        client.setQueryData<MessageUnreadSummary>(["unread"], (previous: MessageUnreadSummary | undefined) => conversationUnreadCleared(previous, current));
      }
      void client.invalidateQueries({ queryKey: queryKeys.conversations });
      void client.invalidateQueries({ queryKey: ["unread"] });
    },
    onError: () => { void client.invalidateQueries({ queryKey: queryKeys.conversations }); },
  });
}

export function useStartConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (targetUserId: string) => conversationsApi.createDirect(targetUserId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.conversations });
      client.invalidateQueries({ queryKey: ["unread"] });
    },
  });
}

/**
 * Mark a single conversation as read once the user opens it. The backend
 * clears the unread count; we then refresh both the conversation list and the
 * lightweight /api/me/unread summary that powers the tab-bar badge.
 */
export function useMarkConversationRead(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (messageId?: string) => conversationsApi.markRead(conversationId, messageId),
    onSuccess: async (ack, messageId) => {
      if (!ack.read) return;
      await client.cancelQueries({ queryKey: queryKeys.conversations });
      await client.cancelQueries({ queryKey: ["unread"] });
      const current = client.getQueryData<import("@/api/types").ConversationViewModel[]>(queryKeys.conversations)?.find(row => row.id === conversationId);
      // A newer inbox row may have arrived while the rendered message was
      // being acknowledged. Its unread count must wait for the server refresh.
      if (!messageId || current?.latestMessage?.id === messageId) {
        client.setQueryData<ConversationList>(queryKeys.conversations, (previous: ConversationList | undefined) => previous?.map(row => row.id === conversationId ? { ...row, unread: 0 } : row));
        client.setQueryData<MessageUnreadSummary>(["unread"], (previous: MessageUnreadSummary | undefined) => conversationUnreadCleared(previous, current));
      }
      void client.invalidateQueries({ queryKey: queryKeys.conversations });
      void client.invalidateQueries({ queryKey: ["unread"] });
    },
  });
}

export function useMessages(conversationId: string, enabled = true) {
  const client = useQueryClient();
  return useInfiniteQuery({
    queryKey: queryKeys.messages(conversationId),
    queryFn: async ({ pageParam, signal }) => {
      try { return await conversationsApi.messages(conversationId, pageParam as string | null, signal); }
      catch (error) {
        await clearDeniedInbox(client, error, queryKeys.messages(conversationId));
        throw error;
      }
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.olderCursor,
    enabled: enabled && Boolean(conversationId),
    // 与网页端同源的自适应轮询：新消息 3s、近活跃 5s、冷会话 8s。
    refetchInterval: (query) => {
      const head = query.state.data?.pages?.[0];
      const latest = head?.items?.[head.items.length - 1];
      const age = latest ? Date.now() - Date.parse(latest.createdAt) : Number.POSITIVE_INFINITY;
      if (age < 60_000) return 3_000;
      if (age < 300_000) return 5_000;
      return 8_000;
    },
  });
}

export function useSendMessage(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; idempotencyKey: string; assertSession?: () => void; senderId?: string; replyToMessageId?: string | null }) => {
      input.assertSession?.();
      return conversationsApi.send(conversationId, input.body, { idempotencyKey: input.idempotencyKey, replyToMessageId: input.replyToMessageId ?? undefined });
    },
    // 乐观气泡：点击发送立即上屏（发送中）；失败保留气泡标红可重发（抖音式），不回滚丢消息。
    onMutate: async (input) => {
      const key = queryKeys.messages(conversationId);
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<{ pages: MessagePage[]; pageParams: unknown[] }>(key);
      const pendingId = `pending-${input.idempotencyKey}`;
      client.setQueryData<{ pages: MessagePage[]; pageParams: unknown[] }>(key, (current) => current ? {
        ...current,
        pages: current.pages.map((page, index) => index === 0 ? {
          ...page,
          items: [...page.items.filter((item) => item.id !== pendingId), {
            id: pendingId,
            conversationId,
            senderId: input.senderId ?? "",
            kind: "text",
            body: input.body,
            replyToMessageId: input.replyToMessageId ?? null,
            createdAt: new Date().toISOString(),
          }],
        } : page),
      } : current);
      return { previous, pendingId };
    },
    onError: (_error, input, context) => {
      const key = queryKeys.messages(conversationId);
      const pendingId = context?.pendingId ?? `pending-${input.idempotencyKey}`;
      client.setQueryData<{ pages: MessagePage[]; pageParams: unknown[] }>(key, (current) => current ? {
        ...current,
        pages: current.pages.map((page) => ({
          ...page,
          items: page.items.map((item) => item.id === pendingId ? { ...item, failed: true } : item),
        })),
      } : current);
    },
    onSuccess: (_data, _input, context) => {
      const key = queryKeys.messages(conversationId);
      const pendingId = context?.pendingId;
      if (pendingId) {
        client.setQueryData<{ pages: MessagePage[]; pageParams: unknown[] }>(key, (current) => current ? {
          ...current,
          pages: current.pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== pendingId) })),
        } : current);
      }
      client.invalidateQueries({ queryKey: key });
      client.invalidateQueries({ queryKey: queryKeys.conversations });
      client.invalidateQueries({ queryKey: ["unread"] });
    },
  });
}

/**
 * Send a message with attached media ids (image messages). Text-only sends
 * keep using useSendMessage; this variant exists so the chat input bar can
 * hand a picked image straight through the existing upload → send pipeline.
 */
export function useSendMessageWithMedia(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { body?: string; mediaIds?: string[]; idempotencyKey: string; assertSession?: () => void }) => {
      input.assertSession?.();
      return conversationsApi.send(conversationId, input.body ?? "", { mediaIds: input.mediaIds, idempotencyKey: input.idempotencyKey });
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
      client.invalidateQueries({ queryKey: queryKeys.conversations });
      client.invalidateQueries({ queryKey: ["unread"] });
    },
  });
}

export function useReactToMessage(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { messageId: string; emoji: string }) =>
      conversationsApi.react(conversationId, input.messageId, input.emoji),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
    },
  });
}

export function useDeleteMessage(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => conversationsApi.remove(conversationId, messageId),
    onSuccess: (_, messageId) => {
      client.setQueryData<{ pages: MessagePage[]; pageParams: unknown[] }>(
        queryKeys.messages(conversationId),
        (current) => current ? {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: page.items.filter((item) => item.id !== messageId),
          })),
        } : current,
      );
      client.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
      client.invalidateQueries({ queryKey: queryKeys.conversations });
      client.invalidateQueries({ queryKey: ["unread"] });
    },
  });
}

export function useRecallMessage(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => conversationsApi.recall(conversationId, messageId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
      client.invalidateQueries({ queryKey: queryKeys.conversations });
      client.invalidateQueries({ queryKey: ["unread"] });
    },
  });
}

/* --------------------------------------------------------------- profile --- */

export function useProfile(id: string) {
  return useQuery({
    queryKey: queryKeys.profile(id),
    queryFn: () => profilesApi.detail(id),
    enabled: Boolean(id),
  });
}

/** Paginated posts for a profile, fetched from the profile's own posts endpoint. */
export function useProfilePosts(id: string) {
  return useInfiniteQuery({
    queryKey: queryKeys.profilePosts(id),
    queryFn: ({ pageParam }) => profilesApi.posts(id, pageParam as string | null),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(id),
  });
}

export function useFollowProfile(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: "follow" | "unfollow") => profilesApi.follow(id, action),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.profile(id) });
    },
  });
}

export function useBlockProfile(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: "block" | "unblock") => profilesApi.block(id, action),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.profile(id) });
      client.invalidateQueries({ queryKey: ["feed"] });
    },
  });
}

export function useMyProfile() {
  return useQuery({ queryKey: queryKeys.me, queryFn: meApi.profile, staleTime: 60_000 });
}

/**
 * Management gate (`/api/me/management`). Resolves to null for users without
 * platform/circle management access (the endpoint 403s), so callers can hide
 * the "管理我的账号与圈子" entry instead of dead-ending.
 */
export function useMyManagement() {
  return useQuery({
    queryKey: ["me", "management"] as const,
    queryFn: async () => {
      try {
        return await meApi.management();
      } catch {
        return null;
      }
    },
    staleTime: 300_000,
  });
}

/**
 * Paginated posts I published (`/api/me/posts`). Powers the W9 内容管理 screen;
 * `useProfilePosts(myId)` stays for the me-page wall so the two surfaces can
 * invalidate independently.
 */
export function useMyPosts() {
  return useInfiniteQuery({
    queryKey: queryKeys.myPosts,
    queryFn: ({ pageParam }) => meApi.posts(pageParam as string | null),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
  });
}

export function usePreferences() {
  return useQuery({ queryKey: queryKeys.preferences, queryFn: meApi.preferences, staleTime: 30_000 });
}

export function useSavePreferences() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (privacy: Partial<PrivacyPreferences>) =>
      meApi.updatePreferences({ privacy }),
    onSuccess: (next) => client.setQueryData(queryKeys.preferences, next),
  });
}

export function useBlocks() {
  return useQuery({ queryKey: queryKeys.blocks, queryFn: blocksApi.list, staleTime: 30_000 });
}

export function useUnblock() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => blocksApi.remove(userId),
    onSuccess: (_data, userId) =>
      client.setQueryData(
        queryKeys.blocks,
        (old: { userId: string }[] | undefined) =>
          old?.filter((item) => item.userId !== userId) ?? [],
      ),
  });
}

/* ----------------------------------------------------------------- search --- */

export function useSearch(query: string, type: string | null) {
  return useQuery({
    queryKey: ["search", query.trim(), type ?? "all"] as const,
    queryFn: () => searchApi.search({ q: query.trim(), type }),
    enabled: query.trim().length > 0,
    staleTime: 60_000,
  });
}

/* -------------------------------------------------------------- collections --- */

export function useCollection(kind: "saved" | "liked") {
  return useQuery({
    queryKey: ["collection", kind] as const,
    queryFn: () => collectionApi[kind](),
    staleTime: 60_000,
  });
}

/* ------------------------------------------------------------------ report --- */

export function useReport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: reportsApi.create,
    onSuccess: () => client.invalidateQueries({ queryKey: ["me"] }),
  });
}

export function useUpdateProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof meApi.updateProfile>[0] & { assertSession?: () => void }) => {
      const { assertSession, ...body } = input;
      assertSession?.();
      return meApi.updateProfile(body);
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.me });
      client.invalidateQueries({ queryKey: ["session"] });
    },
  });
}

/* ------------------------------------------------------ unread / social --- */

export function useUnreadSummary() {
  return useQuery({
    queryKey: ["unread"] as const,
    queryFn: () => meApi.unread(),
    // Cheap counts-only endpoint; refetch on app foreground (focusManager is
    // wired to AppState) and keep badges warm with the same 30s cadence as Web.
    staleTime: 20_000,
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
  });
}

export function useRelationships(id: string, type: "followers" | "following") {
  return useQuery({
    queryKey: ["relationships", id, type] as const,
    queryFn: () => profilesApi.relationships(id, type),
    enabled: Boolean(id),
    staleTime: 60_000,
  });
}

/* ------------------------------------------------------------ network --- */

/**
 * 同学校络：同学推荐（按院系/年级/专业聚合）。W11 对齐 Web /network。
 * The server returns either { items } or { recommendations }; we normalise both
 * shapes into a flat list so the screen can render a single column.
 */
export function useNetworkRecommendations() {
  return useQuery({
    queryKey: ["network", "recommendations"] as const,
    queryFn: async () => {
      const raw = await networkApi.recommendations();
      const list =
        "items" in raw && Array.isArray(raw.items)
          ? raw.items
          : "recommendations" in raw && Array.isArray(raw.recommendations)
            ? raw.recommendations
            : [];
      return list;
    },
    staleTime: 120_000,
  });
}

/* --------------------------------------------------------- growth & me --- */

export function useMyBadges() {
  return useQuery({
    queryKey: ["me", "badges"] as const,
    queryFn: growthApi.badges,
    staleTime: 120_000,
  });
}

/** Save the 3-slot showcase cabinet (slot 1 = primary badge). */
export function useSaveShowcase() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (slots: ShowcaseSlotInput[]) => growthApi.saveShowcase(slots),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["me", "badges"] });
    },
  });
}

/** Public badge cabinet for another user's profile. */
export function useProfileBadges(userId: string) {
  return useQuery({
    queryKey: ["profile-badges", userId] as const,
    queryFn: () => profilesApi.badges(userId),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });
}

export function useMyGrowth() {
  return useQuery({
    queryKey: ["me", "growth"] as const,
    queryFn: growthApi.growth,
    staleTime: 120_000,
  });
}

export function useMyMissions() {
  return useQuery({
    queryKey: ["me", "missions"] as const,
    queryFn: growthApi.missions,
    staleTime: 60_000,
  });
}

export function useMyVerifications() {
  return useQuery({
    queryKey: ["me", "verifications"] as const,
    queryFn: growthApi.verifications,
    staleTime: 60_000,
  });
}

export function useSubmitVerification() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { evidenceType: string; mediaIds: string[] }) =>
      growthApi.submit({ type: "student", evidenceType: input.evidenceType, mediaIds: input.mediaIds, privacyAccepted: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["me", "verifications"] });
      void queryClient.invalidateQueries({ queryKey: ["me", "profile"] });
    },
  });
}

export function useMyTasks() {
  return useQuery({
    queryKey: ["me", "tasks"] as const,
    queryFn: () => tasksApi.list(),
    staleTime: 30_000,
  });
}

export function useCreatorAnalytics() {
  return useQuery({
    queryKey: ["me", "analytics"] as const,
    queryFn: analyticsApi.creator,
    staleTime: 60_000,
  });
}

export function useMyDrafts() {
  return useQuery({
    queryKey: ["me", "drafts"] as const,
    queryFn: draftsApi.list,
    staleTime: 30_000,
  });
}

export function useAnnouncements(placement?: string) {
  return useQuery({
    queryKey: ["announcements", placement ?? "all"] as const,
    queryFn: () => announcementsApi.list(placement),
    staleTime: 120_000,
  });
}
