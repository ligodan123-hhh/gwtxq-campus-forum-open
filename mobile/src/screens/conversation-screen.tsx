import { AppIcon } from "@/components/AppIcon";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  UIManager,
  View,
  type ListRenderItemInfo,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useNavigation,
  useRoute,
  useIsFocused,
  type RouteProp,
} from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { MessageViewModel } from "@/api/types";
import { ActionSheet, type ActionSheetItem } from "@/components/action-sheet";
import { confirm, toast } from "@/components/feedback";
import { Avatar, type IconName } from "@/components/ui";
import { ChatInputBar, type PickedImage } from "@/components/chat-input-bar";
import { SmartImage } from "@/components/smart-image";
import { MessageContextCard } from "@/components/message-context-card";
import { ErrorState, LoadingState } from "@/components/states";
import {
  useConversations,
  useArchivedConversations,
  useConversationRequest,
  useMarkConversationRead,
  useMessages,
  useDeleteMessage,
  useReactToMessage,
  useRecallMessage,
  useSendMessage,
  useSendMessageWithMedia,
  useUnreadSummary,
} from "@/hooks/queries";
import { useInboxRefresh } from "@/hooks/use-inbox-refresh";
import { conversationAccessBlocked, privateMessageAccessDenied } from "@/lib/message-integrity";
import {
  STICKER_BODY,
  STICKER_FAVORITES_KEY,
  isBigEmoji,
  isStickerMessage,
  type StickerFavorite,
} from "@/lib/chat-emoji";
import { useDraft } from "@/hooks/use-draft";
import { useImageMessageIntent } from "@/hooks/use-image-message-intent";
import { useAuth } from "@/auth/auth-context";
import { useSessionOperation } from "@/auth/use-session-operation";
import { formatDayLabel, formatClock } from "@/lib/format";
import { resolveMediaUrl } from "@/lib/media";
import { openResolvedTarget } from "@/lib/navigation";
import { setActivePushConversationId } from "@/lib/push";
import { conversationsApi, mediaApi } from "@/api/endpoints";
import { fontSize, radius, spacing } from "@/theme/tokens";
import { useColors } from "@/theme/ThemeContext";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import type { RootStackParamList } from "@/navigation/types";

type ConversationRoute = RouteProp<RootStackParamList, "Conversation">;
type ConversationNav = NativeStackNavigationProp<RootStackParamList, "Conversation">;

type ThreadScrollEvent = { nativeEvent: {
  contentOffset: { y: number };
  contentSize: { height: number };
  layoutMeasurement: { height: number };
} };

/** Reactions accepted by the server's messages/:id/reactions endpoint. */
const MESSAGE_EMOJIS = ["👍", "❤️", "😂", "😮", "😢"] as const;

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/**
 * Private conversation thread (2.0).
 *
 * Header shows the peer's avatar + nickname; the composer is the upgraded
 * ChatInputBar (voice / emoji / image / camera / send / "+" panel). Opening
 * the thread marks it read so the list and tab-bar badge clear.
 */
export function ConversationScreen() {
  const colors = useColors();
  const keyboardInset = useKeyboardInset();
  const styles = useStyles();

  const { params } = useRoute<ConversationRoute>();
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const conversationId = params.conversationId;
  const sessionOperation = useSessionOperation(conversationId);
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [accessDenied, setAccessDenied] = useState(false);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", status => setForeground(status === "active"));
    return () => subscription.remove();
  }, []);
  const messages = useMessages(conversationId, focused && foreground);
  const conversations = useConversations(focused && foreground);
  const send = useSendMessage(conversationId);
  const sendMedia = useSendMessageWithMedia(conversationId);
  const imageIntent = useImageMessageIntent(conversationId);
  const markRead = useMarkConversationRead(conversationId);
  const request = useConversationRequest();
  const unread = useUnreadSummary();
  const lastReadMessageRef = useRef<string | null>(null);
  const lastReadAttemptRef = useRef<string | null>(null);
  const requestActionLock = useRef(false);
  const [requestBusy, setRequestBusy] = useState(false);
  const [draft, setDraft, , flushDraft, textSendLock, textSendPending] = useDraft(`message.${conversationId}`, { message: true });
  const draftRef = useRef(draft);
  draftRef.current = draft;
  // 停留在本会话时抑制该会话的系统横幅（消息已在眼前）。
  useEffect(() => {
    setActivePushConversationId(focused ? conversationId : null);
    return () => setActivePushConversationId(null);
  }, [focused, conversationId]);

  const knownDenied = accessDenied || privateMessageAccessDenied(messages.error);
  const activeConversation = knownDenied ? undefined : conversations.data?.find((item) => item.id === conversationId);
  const archivedConversations = useArchivedConversations(focused && foreground && conversations.isSuccess && !activeConversation);
  const conversation = activeConversation ?? archivedConversations.data?.find((item) => item.id === conversationId);
  const myId = session?.user.id;

  const navigation = useNavigation<ConversationNav>();
  const reactToMessage = useReactToMessage(conversationId);
  const deleteMessage = useDeleteMessage(conversationId);
  const recallMessage = useRecallMessage(conversationId);
  const [activeMessage, setActiveMessage] = useState<MessageViewModel | null>(null);
  const [recalledBodies, setRecalledBodies] = useState<Record<string, string>>({});
  const [replyTo, setReplyTo] = useState<MessageViewModel | null>(null);
  useEffect(() => {
    const blocked = conversationAccessBlocked(accessDenied, messages);
    if (blocked) setActiveMessage(null);
    if (blocked !== accessDenied) setAccessDenied(blocked);
  }, [accessDenied, messages.error, messages.isSuccess, messages.isFetchedAfterMount, messages.dataUpdatedAt, messages.data]);

  // Show the peer in the header: avatar + nickname (not a generic "私信").
  const displayTitle = knownDenied ? "会话" : conversation?.title || params.title || "私信";
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <View style={styles.headerTitleRow}>
          <Avatar
            uri={resolveMediaUrl(conversation?.avatarUrl ?? null)}
            initials={(conversation?.initials ?? "?").slice(0, 1)}
            size={30}
          />
          <Text style={styles.headerName} numberOfLines={1}>
            {displayTitle}
          </Text>
          {conversation?.campusAccessStatus === "approved" ? (
            <AppIcon name="checkmark-circle" size={15} color={colors.accentBlueFg} />
          ) : null}
        </View>
      ),
    });
  }, [navigation, displayTitle, conversation?.avatarUrl, conversation?.initials]);

  const handleReact = useCallback(
    (message: MessageViewModel, emoji: string) => {
      if (knownDenied) return;
      setActiveMessage(null);
      reactToMessage.mutate({ messageId: message.id, emoji });
    },
    [reactToMessage, knownDenied],
  );

  const handleRecall = useCallback(
    (message: MessageViewModel) => {
      if (knownDenied) return;
      if (message.body) {
        setRecalledBodies((current) => ({ ...current, [message.id]: message.body }));
      }
      recallMessage.mutate(message.id, {
        onError: () => toast("只能撤回自己发送的消息。"),
      });
    },
    [recallMessage, knownDenied],
  );

  const handleDelete = useCallback((message: MessageViewModel) => {
    if (knownDenied) return;
    void confirm({
      title: "删除消息",
      message: "确定删除这条消息吗？此操作不可撤销。",
      confirmLabel: "删除",
      danger: true,
    }).then((ok) => {
      if (!ok) return;
      setActiveMessage(null);
      deleteMessage.mutate(message.id, { onError: () => toast("消息删除失败，请稍后重试。") });
    });
  }, [deleteMessage, knownDenied]);

  const handleShare = useCallback((message: MessageViewModel) => {
    if (knownDenied) return;
    Share.share({ message: message.body }).catch(() => undefined);
  }, [knownDenied]);

  const handleCopy = useCallback((message: MessageViewModel) => {
    setActiveMessage(null);
    void Clipboard.setStringAsync(message.body).then(() => toast("已复制消息内容。"));
  }, []);

  const handleQuote = useCallback((message: MessageViewModel) => {
    setActiveMessage(null);
    setReplyTo(message);
  }, []);

  const handleAddSticker = useCallback((message: MessageViewModel) => {
    setActiveMessage(null);
    const media = message.media?.[0];
    if (!media?.url) return;
    const favorite: StickerFavorite = {
      mediaId: media.id,
      url: resolveMediaUrl(media.url) ?? media.url,
      width: media.width,
      height: media.height,
    };
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(STICKER_FAVORITES_KEY);
        const current = raw ? (JSON.parse(raw) as StickerFavorite[]) : [];
        const next = [favorite, ...current.filter((item) => item.mediaId !== favorite.mediaId)].slice(0, 60);
        await AsyncStorage.setItem(STICKER_FAVORITES_KEY, JSON.stringify(next));
        toast("已添加到表情，可在表情面板「收藏」里发送。");
      } catch {
        toast("收藏表情失败，请稍后重试。");
      }
    })();
  }, []);

  const handleSendSticker = useCallback((favorite: StickerFavorite) => {
    if (knownDenied) return;
    sendMedia.mutate(
      { body: STICKER_BODY, mediaIds: [favorite.mediaId], idempotencyKey: `sticker-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, assertSession: sessionOperation.check },
      { onError: () => toast("表情发送失败，请重试。") },
    );
  }, [knownDenied, sendMedia, sessionOperation]);

  const handleRetryFailed = useCallback((message: MessageViewModel) => {
    if (knownDenied || !message.id.startsWith("pending-")) return;
    const idempotencyKey = message.id.slice("pending-".length);
    send.mutate(
      { body: message.body, idempotencyKey, senderId: myId, replyToMessageId: message.replyToMessageId ?? null, assertSession: sessionOperation.check },
      { onError: () => toast("发送失败，请检查网络后重试。") },
    );
  }, [knownDenied, send, myId, sessionOperation]);

  const canDelete = (message: MessageViewModel) =>
    !knownDenied &&
    message.senderId === myId &&
    !message.recalledAt &&
    !message.id.startsWith("pending-") &&
    !message.failed &&
    !["system", "task"].includes(message.kind);

  const canRecall = (message: MessageViewModel) =>
    !knownDenied &&
    message.senderId === myId &&
    !message.recalledAt &&
    !message.id.startsWith("pending-") &&
    !message.failed &&
    !["system", "task"].includes(message.kind);

  const sheetItems: ActionSheetItem[] = activeMessage && !knownDenied
    ? [
        ...(canDelete(activeMessage)
          ? [
              {
                key: "delete",
                label: "删除",
                description: "删除自己发送的这条消息",
                icon: "trash-outline" as IconName,
                danger: true,
                onSelect: () => handleDelete(activeMessage),
              },
            ]
          : []),
        ...(canRecall(activeMessage)
          ? [
              {
                key: "recall",
                label: "撤回",
                description: "撤回后双方都将看不到这条消息",
                icon: "arrow-undo-outline" as IconName,
                danger: true,
                onSelect: () => handleRecall(activeMessage),
              },
            ]
          : []),
        ...(activeMessage.body.trim()
          ? [{
              key: "share",
              label: "分享",
              icon: "share-social-outline" as IconName,
              onSelect: () => handleShare(activeMessage),
            }]
          : []),
        ...(activeMessage.body.trim() && !activeMessage.recalledAt
          ? [{
              key: "copy",
              label: "复制",
              icon: "copy-outline" as IconName,
              onSelect: () => handleCopy(activeMessage),
            }]
          : []),
        ...(!activeMessage.recalledAt && !activeMessage.failed
          ? [{
              key: "quote",
              label: "引用回复",
              icon: "chatbubble-ellipses-outline" as IconName,
              onSelect: () => handleQuote(activeMessage),
            }]
          : []),
        ...(activeMessage.kind === "image" && activeMessage.media?.[0]?.url && !activeMessage.recalledAt
          ? [{
              key: "sticker",
              label: "添加到表情",
              icon: "heart-outline" as IconName,
              onSelect: () => handleAddSticker(activeMessage),
            }]
          : []),
      ]
    : [];

  const reactionBar = activeMessage && !knownDenied ? (
    <View style={styles.reactionBar}>
      {MESSAGE_EMOJIS.map((emoji) => {
        const reacted = activeMessage.reactions?.find((r) => r.emoji === emoji)?.reacted;
        return (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            accessibilityLabel={`以 ${emoji} 回应`}
            onPress={() => handleReact(activeMessage, emoji)}
            style={({ pressed }) => [
              styles.reactionEmojiBtn,
              reacted && styles.reactionEmojiActive,
              pressed && styles.reactionEmojiPressed,
            ]}
          >
            <Text style={styles.reactionEmoji}>{emoji}</Text>
          </Pressable>
        );
      })}
    </View>
  ) : null;

  // Page 0 is the newest window (oldest-first inside); later pages hold older
  // messages, so reverse page order then flatten to oldest -> newest.
  const ordered = useMemo(
    () => [...(messages.data?.pages ?? [])].reverse().flatMap((page) => page.items),
    [messages.data],
  );
  const headPage = messages.data?.pages[0];
  const peerTyping = Boolean(headPage?.peerTyping) && conversation?.type === "dm";
  const peerReadMessageId = headPage?.peerReadMessageId ?? null;
  const peerReadIndex = useMemo(
    () => (peerReadMessageId ? ordered.findIndex((entry) => entry.id === peerReadMessageId) : -1),
    [ordered, peerReadMessageId],
  );
  const lastOwnIndex = useMemo(() => {
    for (let index = ordered.length - 1; index >= 0; index -= 1) {
      const entry = ordered[index];
      if (entry.senderId === myId && !entry.id.startsWith("pending-") && !entry.failed && !entry.recalledAt) return index;
    }
    return -1;
  }, [ordered, myId]);
  const previousCountRef = useRef(ordered.length);
  useEffect(() => {
    if (ordered.length !== previousCountRef.current) {
      previousCountRef.current = ordered.length;
      LayoutAnimation.configureNext({ duration: 180, update: { type: LayoutAnimation.Types.easeInEaseOut } });
    }
  }, [ordered.length]);
  // 抖音式「对方正在输入」：仅在自己输入框有文字时向服务端心跳，停止输入即清除。
  // draft 走 ref：每键重启 effect 会让对方指示闪烁并放大请求量。
  useEffect(() => {
    if (!focused || !foreground || knownDenied || !conversationId) return;
    const ping = (active: boolean) => {
      void conversationsApi.typing(conversationId, active).catch(() => undefined);
    };
    if (draftRef.current.trim()) ping(true);
    const timer = setInterval(() => ping(Boolean(draftRef.current.trim())), 3000);
    return () => {
      clearInterval(timer);
      ping(false);
    };
  }, [focused, foreground, knownDenied, conversationId]);
  const refreshThread = useCallback((reason: "focus" | "resume" | "interval") => {
    if (reason !== "interval") { lastReadMessageRef.current = null; lastReadAttemptRef.current = null; }
    void messages.refetch({ cancelRefetch: false });
    void conversations.refetch({ cancelRefetch: false });
    void unread.refetch({ cancelRefetch: false });
  }, [messages.refetch, conversations.refetch, unread.refetch]);
  useInboxRefresh(refreshThread);

  const listRef = useRef<FlatList<MessageViewModel>>(null);
  // Following the tail is user intent; layout-generated scroll events cannot
  // revoke it when a message or the keyboard changes the list dimensions.
  const nearBottomRef = useRef(true);
  const userScrollingRef = useRef(false);
  // Read receipts cover only messages successfully loaded by the focused screen,
  // and only while the user is actually at the tail (scrolled-up history stays unread).
  useEffect(() => {
    const latest = ordered[ordered.length - 1];
    // Optimistic bubbles carry synthetic ids; receipts must wait for the server id.
    if (!focused || !foreground || knownDenied || !messages.isSuccess || messages.isFetching || !messages.isFetchedAfterMount ||
      !nearBottomRef.current ||
      !latest || latest.id.startsWith("pending-") || markRead.isPending || lastReadMessageRef.current === latest.id) return;
    const attemptKey = `${latest.id}:${messages.dataUpdatedAt}`;
    if (lastReadAttemptRef.current === attemptKey) return;
    lastReadAttemptRef.current = attemptKey;
    markRead.mutate(latest.id, {
      onSuccess: () => { lastReadMessageRef.current = latest.id; },
      // Receipts are background housekeeping: stay silent and retry after the next successful fetch.
      onError: () => { /* keep attemptKey so a failed receipt retries only on a new GET */ },
    });
  }, [focused, foreground, knownDenied, conversationId, messages.isSuccess, messages.isFetching, messages.isFetchedAfterMount, messages.dataUpdatedAt, ordered, markRead.isPending, markRead.mutate]);
  const historyPageRequestedRef = useRef(false);
  const scrollMetricsRef = useRef<{ y: number; contentHeight: number; viewportHeight: number } | null>(null);

  const followConversationTail = useCallback(() => {
    if (!nearBottomRef.current || userScrollingRef.current) return;
    requestAnimationFrame(() => {
      if (nearBottomRef.current && !userScrollingRef.current) listRef.current?.scrollToEnd({ animated: true });
    });
  }, []);

  const scrollToEnd = useCallback(() => {
    nearBottomRef.current = true;
    userScrollingRef.current = false;
    followConversationTail();
  }, [followConversationTail]);

  const handleScroll = useCallback(
    (event: ThreadScrollEvent) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const previous = scrollMetricsRef.current;
      const metrics = { y: contentOffset.y, contentHeight: contentSize.height, viewportHeight: layoutMeasurement.height };
      scrollMetricsRef.current = metrics;
      const layoutChanged = previous && (previous.contentHeight !== metrics.contentHeight || previous.viewportHeight !== metrics.viewportHeight);
      if (!userScrollingRef.current) return;
      if (previous && layoutChanged) {
        const contentDelta = metrics.contentHeight - previous.contentHeight;
        const viewportDelta = metrics.viewportHeight - previous.viewportHeight;
        const clampOffset = (offset: number) => Math.max(0, Math.min(offset, Math.max(0, metrics.contentHeight - metrics.viewportHeight)));
        // Layout may keep the offset, preserve an anchor after prepend, or
        // shift/clamp it during resize. A simultaneous drag can move beyond
        // those offsets and must still update the user's follow intent.
        const layoutOnly = [previous.y, previous.y + contentDelta, previous.y - viewportDelta, previous.y + contentDelta - viewportDelta]
          .some(offset => Math.abs(clampOffset(offset) - metrics.y) < 1);
        if (layoutOnly) return;
      }
      if (!previous || previous.y !== metrics.y) nearBottomRef.current = metrics.contentHeight - metrics.viewportHeight - metrics.y < 140;
      if (metrics.y < 80 && !historyPageRequestedRef.current && messages.hasNextPage && !messages.isFetching) {
        historyPageRequestedRef.current = true;
        void messages.fetchNextPage({ cancelRefetch: false });
      }
    },
    [messages.hasNextPage, messages.isFetching, messages.fetchNextPage],
  );

  const handleScrollBeginDrag = useCallback((event: ThreadScrollEvent) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    userScrollingRef.current = true;
    historyPageRequestedRef.current = false;
    scrollMetricsRef.current = { y: contentOffset.y, contentHeight: contentSize.height, viewportHeight: layoutMeasurement.height };
  }, []);

  const handleMomentumScrollBegin = useCallback(() => { userScrollingRef.current = true; }, []);
  const handleScrollEnd = useCallback((event: ThreadScrollEvent) => {
    handleScroll(event);
    userScrollingRef.current = false;
    followConversationTail();
  }, [handleScroll, followConversationTail]);

  const handleSend = useCallback(async () => {
    const body = draft.trim();
    if (!body || !sessionOperation.isCurrent() || knownDenied || textSendLock.current || send.isPending || requestBusy || (conversation?.requestStatus === "pending" && conversation.requestDirection === "incoming")) return;
    textSendLock.current = true;
    try {
      const acknowledgeDraft = await flushDraft(body);
      if (!acknowledgeDraft.idempotencyKey) throw new Error("消息草稿保存失败，请重试。");
      sessionOperation.check();
      await send.mutateAsync({ body, idempotencyKey: acknowledgeDraft.idempotencyKey, assertSession: sessionOperation.check, senderId: myId, replyToMessageId: replyTo?.id ?? null });
      await acknowledgeDraft();
      if (!sessionOperation.isCurrent()) return;
      setReplyTo(null);
      scrollToEnd();
    } catch (error) {
      if (!sessionOperation.isCurrent()) return;
      toast(error instanceof Error ? error.message : "消息发送失败，请重试。", "error");
    } finally { textSendLock.current = false; }
  }, [draft, send, flushDraft, scrollToEnd, conversation?.requestStatus, conversation?.requestDirection, requestBusy, knownDenied, sessionOperation, myId, replyTo]);

  const handleRequest = useCallback(async (action: "accept" | "reject") => {
    if (!conversation || requestActionLock.current) return;
    requestActionLock.current = true;
    setRequestBusy(true);
    try {
      if (action === "reject" && !await confirm({ title: "拒绝消息请求？", message: "拒绝后这次会话将关闭，对方不能继续发送消息。", confirmLabel: "拒绝请求", danger: true })) return;
      await request.mutateAsync({ conversationId, action, actingAccountId: conversation.actingAccountId });
      toast(action === "accept" ? "已接受消息请求，可以继续聊天" : "已拒绝消息请求", "success");
      if (action === "reject") navigation.goBack();
    } catch (error) { toast(error instanceof Error ? error.message : "消息请求处理失败，请重试。", "error"); }
    finally { requestActionLock.current = false; setRequestBusy(false); }
  }, [conversation, conversationId, request, navigation]);

  /**
   * Upload the picked image through the three-step media handshake and send
   * it as a message attachment.
   */
  const handleSendImage = useCallback(
    async (asset: PickedImage) => {
      if (knownDenied) return;
      try {
       await imageIntent.run(async () => {
        sessionOperation.check();
        if (imageIntent.current()) throw new Error("请先重试或停止重试上一张图片。");
        const response = await fetch(asset.uri);
        sessionOperation.check();
        const bytes = await response.arrayBuffer();
        sessionOperation.check();
        const isPng = asset.uri.toLowerCase().includes(".png");
        const mimeType = isPng ? "image/png" : "image/jpeg";
        const ticket = await mediaApi.requestUpload({
          mimeType,
          byteSize: bytes.byteLength,
          purpose: "message",
          extension: isPng ? "png" : "jpg",
        });
        sessionOperation.check();
        await mediaApi.uploadBinary(ticket, bytes, mimeType);
        sessionOperation.check();
        const complete = await mediaApi.complete({
          mediaId: ticket.mediaId ?? "",
          width: asset.width,
          height: asset.height,
        });
        sessionOperation.check();
        const mediaId = complete.id ?? ticket.mediaId;
        if (!mediaId) throw new Error("上传未返回媒体 id");
        const attempt = await imageIntent.save(mediaId);
        sessionOperation.check();
        await sendMedia.mutateAsync({ body: "", mediaIds: [attempt.mediaId], idempotencyKey: attempt.idempotencyKey, assertSession: sessionOperation.check });
        await imageIntent.clear(attempt.idempotencyKey);
        sessionOperation.check();
        scrollToEnd();
       });
      } catch (error) {
        if (!sessionOperation.isCurrent()) return;
        toast(error instanceof Error ? error.message : "图片发送失败，请重试。", "error");
      }
    },
    [sendMedia, scrollToEnd, knownDenied, sessionOperation, imageIntent],
  );

  const handleImageRetry = async (cancel = false) => {
    if (knownDenied) return;
    try {
      await imageIntent.run(async () => {
        sessionOperation.check();
        const attempt = imageIntent.current();
        if (!attempt) return;
        if (!cancel) {
          await sendMedia.mutateAsync({ body: "", mediaIds: [attempt.mediaId], idempotencyKey: attempt.idempotencyKey, assertSession: sessionOperation.check });
        }
        // Stopping a retry never deletes media: the original send may exist.
        await imageIntent.clear(attempt.idempotencyKey);
        if (!cancel && sessionOperation.isCurrent()) scrollToEnd();
      });
    } catch (error) {
      if (sessionOperation.isCurrent()) toast(error instanceof Error ? error.message : "图片发送失败，请重试。", "error");
    }
  };

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<MessageViewModel>) => {
      const isMine = item.senderId === myId;
      const previous = ordered[index - 1];
      const showDay =
        !previous ||
        new Date(previous.createdAt).toDateString() !== new Date(item.createdAt).toDateString();
      // 同一发送者 5 分钟内的连续消息合并显示（抖音式）：不重复头像与时间。
      const grouped =
        Boolean(previous) &&
        !showDay &&
        previous!.senderId === item.senderId &&
        !previous!.recalledAt &&
        !item.recalledAt &&
        !previous!.id.startsWith("pending-") &&
        !item.id.startsWith("pending-") &&
        Date.parse(item.createdAt) - Date.parse(previous!.createdAt) < 300_000;
      if (item.recalledAt) {
        const recalledBody = isMine ? recalledBodies[item.id] : undefined;
        return (
          <View>
            {showDay ? (
              <Text style={styles.dayLabel}>{formatDayLabel(new Date(item.createdAt))}</Text>
            ) : null}
            <View style={styles.recalledRow}>
              <Text style={styles.recalledLabel}>{isMine ? "你撤回了一条消息" : "对方撤回了一条消息"}</Text>
              {recalledBody ? (
                <Pressable
                  onPress={() => setDraft(recalledBody)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.recalledEditBtn, pressed && styles.bubblePressed]}
                >
                  <Text style={styles.recalledEdit}>重新编辑</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      }
      const sticker = isStickerMessage(item.kind, item.body);
      const big = item.kind === "text" && isBigEmoji(item.body);
      const quoted = item.replyToMessageId ? ordered.find((entry) => entry.id === item.replyToMessageId) : undefined;
      const readReceipt = isMine && index === lastOwnIndex
        ? (peerReadMessageId && peerReadIndex >= 0 && index <= peerReadIndex ? "read" : "unread")
        : null;
      return (
        <View>
          {showDay ? (
            <Text style={styles.dayLabel}>{formatDayLabel(new Date(item.createdAt))}</Text>
          ) : null}
          <View style={[styles.messageRow, isMine ? styles.messageRowMine : styles.messageRowTheirs]}>
            {!isMine && conversation ? (
              grouped ? <View style={styles.avatarSpacer} /> : <Avatar uri={conversation.avatarUrl} initials={conversation.initials} size={30} />
            ) : null}
            <View style={styles.bubbleCol}>
              {quoted ? (
                <View style={styles.quoteBlock}>
                  <Text style={styles.quoteText} numberOfLines={2}>
                    {quoted.senderId === myId ? "我" : conversation?.title ?? "对方"}：{quoted.recalledAt ? "消息已撤回" : quoted.body || "[图片]"}
                  </Text>
                </View>
              ) : null}
              {sticker && item.media?.[0] ? (
                <Pressable
                  onLongPress={() => setActiveMessage(item)}
                  delayLongPress={260}
                  accessibilityRole="button"
                  accessibilityLabel="表情操作"
                  style={styles.stickerWrap}
                >
                  <SmartImage
                    uri={resolveMediaUrl(item.media[0].url)}
                    kind="post"
                    contentFit="contain"
                    style={styles.stickerImage}
                  />
                </Pressable>
              ) : item.media && item.media.length > 0 ? (
                <View style={styles.mediaWrap}>
                  {item.media.map((m) => (
                    <Pressable
                      key={m.id}
                      style={styles.mediaBubble}
                      accessibilityRole="imagebutton"
                      accessibilityLabel="查看图片"
                      onPress={() => navigation.navigate("ImageViewer", {
                        urls: (item.media ?? []).map((entry) => resolveMediaUrl(entry.url)).filter((url): url is string => Boolean(url)),
                        index: (item.media ?? []).findIndex((entry) => entry.id === m.id),
                      })}
                      onLongPress={() => setActiveMessage(item)}
                      delayLongPress={260}
                    >
                      <SmartImage
                        uri={resolveMediaUrl(m.url)}
                        kind="post"
                        contentFit="cover"
                        style={StyleSheet.absoluteFill}
                      />
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {!sticker && (item.kind === "task" || item.kind === "content") ? (
                <MessageContextCard message={item} onOpen={target => openResolvedTarget(navigation, target)} onLongPress={() => setActiveMessage(item)} />
              ) : big ? (
                <Pressable
                  onLongPress={() => setActiveMessage(item)}
                  delayLongPress={260}
                  accessibilityRole="button"
                  accessibilityLabel="消息操作"
                  style={styles.bigEmojiWrap}
                >
                  <Text style={styles.bigEmojiText}>{item.body}</Text>
                </Pressable>
              ) : item.body ? (
              <Pressable
                onLongPress={() => setActiveMessage(item)}
                delayLongPress={260}
                accessibilityRole="button"
                accessibilityLabel="消息操作"
                style={({ pressed }) => [
                  styles.bubble,
                  isMine ? styles.bubbleMine : styles.bubbleTheirs,
                  (item.media && item.media.length > 0 ? styles.bubbleWithMedia : null),
                  pressed && styles.bubblePressed,
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    isMine && styles.bubbleTextMine,
                  ]}
                >
                  {item.body}
                </Text>
              </Pressable>
              ) : null}
              {item.id.startsWith("pending-") ? (
                item.failed ? (
                  <Pressable
                    onPress={() => handleRetryFailed(item)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.failedRow, pressed && styles.bubblePressed]}
                  >
                    <AppIcon name="alert-circle-outline" size={14} color={colors.danger} />
                    <Text style={styles.failedLabel}>发送失败 · 点按重发</Text>
                  </Pressable>
                ) : (
                  <Text style={[styles.pendingLabel, isMine ? styles.pendingLabelMine : null]}>发送中…</Text>
                )
              ) : null}
              {item.reactions && item.reactions.length > 0 ? (
                <View
                  style={[
                    styles.reactionRow,
                    isMine ? styles.reactionRowMine : styles.reactionRowTheirs,
                  ]}
                >
                  {item.reactions.map((reaction) => (
                    <View
                      key={reaction.emoji}
                      style={[styles.reactionPill, reaction.reacted && styles.reactionPillActive]}
                    >
                      <Text style={styles.reactionPillEmoji}>{reaction.emoji}</Text>
                      {reaction.count > 0 ? (
                        <Text
                          style={[
                            styles.reactionPillCount,
                            reaction.reacted && styles.reactionPillCountActive,
                          ]}
                        >
                          {reaction.count}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}
              {grouped && !readReceipt ? null : (
                <View style={[styles.metaRow, isMine ? styles.metaRowMine : null]}>
                  {grouped ? null : <Text style={styles.messageTime}>{formatClock(new Date(item.createdAt))}</Text>}
                  {readReceipt ? (
                    <Text style={[styles.readReceipt, readReceipt === "read" && styles.readReceiptRead]}>
                      {readReceipt === "read" ? "已读" : "未读"}
                    </Text>
                  ) : null}
                </View>
              )}
            </View>
          </View>
        </View>
      );
    },
    [ordered, myId, conversation, navigation, styles, recalledBodies, lastOwnIndex, peerReadMessageId, peerReadIndex, handleRetryFailed, setDraft],
  );

  if (messages.isLoading) return <LoadingState label="正在加载消息…" />;
  if (knownDenied || (messages.isError && !messages.data)) {
    return (
      <ErrorState
        message={messages.error instanceof Error ? messages.error.message : "会话访问已失效，请重新加载。"}
        onRetry={() => void messages.refetch()}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { paddingBottom: keyboardInset }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 92 : 0}
    >
      <FlatList
        ref={listRef}
        data={ordered}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        onScroll={handleScroll}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEnd}
        onMomentumScrollBegin={handleMomentumScrollBegin}
        onMomentumScrollEnd={handleScrollEnd}
        scrollEventThrottle={16}
        onContentSizeChange={followConversationTail}
        onLayout={followConversationTail}
        ListHeaderComponent={
          messages.isFetchingNextPage ? (
            <View style={styles.loadingMore}>
              <ActivityIndicator size="small" color={colors.textTertiary} />
            </View>
          ) : null
        }
      />

      {conversation?.requestStatus === "pending" && conversation.requestDirection === "incoming" ? (
        <View style={styles.requestBanner}>
          <Text style={styles.requestText}>对方想和你聊天。先查看消息，接受后即可回复。</Text>
          <View style={styles.requestActions}>
            <Pressable onPress={() => { void handleRequest("reject"); }} disabled={requestBusy} style={[styles.requestButton, requestBusy && { opacity: 0.5 }]} accessibilityRole="button" accessibilityState={{ disabled: requestBusy }}>
              <Text style={styles.requestText}>拒绝请求</Text>
            </Pressable>
            <Pressable onPress={() => { void handleRequest("accept"); }} disabled={requestBusy} style={[styles.requestButton, styles.requestAccept, requestBusy && { opacity: 0.5 }]} accessibilityRole="button" accessibilityState={{ disabled: requestBusy }}>
              <Text style={styles.requestAcceptText}>{requestBusy ? "正在处理…" : "接受请求"}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {messages.isError ? <Text style={styles.sendError}>{messages.error instanceof Error ? messages.error.message : "消息刷新失败，请重试。"}</Text> : null}
      {!knownDenied && (imageIntent.attempt || imageIntent.error) ? (
        <View style={styles.requestBanner}>
          <Text style={styles.requestText}>{imageIntent.busy ? "正在发送图片…" : imageIntent.error ?? "图片发送结果尚未确认，可重试确认。停止重试不会撤回已发送的图片。"}</Text>
          <View style={styles.requestActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="重试图片发送" disabled={imageIntent.busy} onPress={() => { void handleImageRetry(); }} style={styles.requestButton}>
              <Text style={styles.requestText}>{imageIntent.busy ? "正在处理…" : "重试"}</Text>
            </Pressable>
            {imageIntent.attempt ? <Pressable accessibilityRole="button" accessibilityLabel="停止重试图片发送" disabled={imageIntent.busy} onPress={() => { void handleImageRetry(true); }} style={styles.requestButton}>
              <Text style={styles.requestText}>停止重试</Text>
            </Pressable> : null}
          </View>
        </View>
      ) : null}
      {conversation?.requestStatus === "rejected" ? (
        <View style={styles.requestBanner}>
          <Text style={styles.requestText}>会话请求已被拒绝，当前仅可查看历史消息。状态变化后可刷新重试。</Text>
          <Pressable accessibilityRole="button" onPress={() => { void conversations.refetch(); }} style={styles.requestButton}>
            <Text style={styles.requestText}>刷新会话状态</Text>
          </Pressable>
        </View>
      ) : !(conversation?.requestStatus === "pending" && conversation.requestDirection === "incoming") ? (
      <>
      {peerTyping ? (
        <View style={styles.typingRow}>
          <Text style={styles.typingText}>对方正在输入…</Text>
        </View>
      ) : null}
      {replyTo ? (
        <View style={styles.replyChip}>
          <Text style={styles.replyChipText} numberOfLines={1}>
            回复 {replyTo.senderId === myId ? "我" : conversation?.title ?? "对方"}：{replyTo.body || "[图片]"}
          </Text>
          <Pressable
            onPress={() => setReplyTo(null)}
            accessibilityRole="button"
            accessibilityLabel="取消引用"
            style={({ pressed }) => [styles.replyChipClose, pressed && styles.bubblePressed]}
          >
            <AppIcon name="close-circle-outline" size={16} color={colors.textTertiary} />
          </Pressable>
        </View>
      ) : null}
      <ChatInputBar
        draft={draft}
        onChangeDraft={setDraft}
        onSendText={handleSend}
        onSendImage={handleSendImage}
        onSendSticker={handleSendSticker}
        sending={textSendPending || send.isPending || sendMedia.isPending || imageIntent.busy}
      />
      </>
      ) : null}
      <View style={{ height: Math.max(insets.bottom, spacing.sm), backgroundColor: colors.surface }} />
      {send.isError ? (
        <Text style={styles.sendError}>{(send.error as Error).message}</Text>
      ) : null}

      <ActionSheet
        visible={Boolean(activeMessage) && !knownDenied}
        onClose={() => setActiveMessage(null)}
        headerSlot={reactionBar}
        items={sheetItems}
      />
    </KeyboardAvoidingView>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  headerTitleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, maxWidth: 220 },
  headerName: { fontSize: fontSize.body, fontWeight: "700", color: colors.text },
  listContent: { paddingVertical: spacing.md },
  dayLabel: {
    alignSelf: "center",
    marginVertical: spacing.md,
    fontSize: fontSize.caption,
    color: colors.textTertiary,
  },
  messageRow: { paddingHorizontal: spacing.lg, marginBottom: spacing.md, maxWidth: "100%" },
  messageRowMine: { alignItems: "flex-end" },
  messageRowTheirs: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  bubbleCol: { maxWidth: "78%" },
  bubble: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 1,
    borderRadius: radius.lg,
  },
  bubbleMine: {
    backgroundColor: colors.brand,
    borderBottomRightRadius: 5,
  },
  bubbleTheirs: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderBottomLeftRadius: 5,
  },
  bubbleText: { fontSize: fontSize.body, color: colors.text, lineHeight: 21 },
  bubbleTextMine: { color: colors.textInverse },
  bubbleWithMedia: { marginTop: 4 },
  mediaWrap: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  mediaBubble: {
    width: 220,
    height: 220,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.surfaceMuted,
  },
  bubblePressed: { opacity: 0.82 },
  bubbleRecalled: { fontStyle: "italic", opacity: 0.7 },
  pendingLabel: { fontSize: fontSize.caption, color: colors.textTertiary, marginTop: 2 },
  pendingLabelMine: { textAlign: "right" },
  reactionBar: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xs,
    gap: spacing.xs,
  },
  reactionEmojiBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  reactionEmojiActive: { backgroundColor: colors.brandSoft },
  reactionEmojiPressed: { backgroundColor: colors.surfaceMuted },
  reactionEmoji: { fontSize: 26 },
  reactionRow: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 4 },
  reactionRowMine: { justifyContent: "flex-end" },
  reactionRowTheirs: { justifyContent: "flex-start" },
  reactionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
  },
  reactionPillActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
  reactionPillEmoji: { fontSize: 12, lineHeight: 15 },
  reactionPillCount: { fontSize: 11, color: colors.textSecondary, fontWeight: "600" },
  reactionPillCountActive: { color: colors.brandInk },
  messageTime: {
    marginTop: 3,
    fontSize: 10,
    color: colors.textTertiary,
  },
  loadingMore: { paddingVertical: spacing.md, alignItems: "center" },
  requestBanner: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.brandSoft,
  },
  requestText: { fontSize: fontSize.caption, color: colors.brand },
  requestActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  requestButton: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.md, backgroundColor: colors.surface },
  requestAccept: { backgroundColor: colors.brand },
  requestAcceptText: { color: colors.textInverse, fontSize: fontSize.footnote, fontWeight: "700" },
  sendError: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    fontSize: fontSize.caption,
    color: colors.danger,
  },
  recalledRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, paddingVertical: spacing.xs },
  recalledLabel: { fontSize: fontSize.caption, color: colors.textTertiary },
  recalledEditBtn: { minHeight: 28, justifyContent: "center", paddingHorizontal: spacing.xs },
  recalledEdit: { fontSize: fontSize.caption, color: colors.brand, fontWeight: "600" },
  quoteBlock: {
    alignSelf: "stretch",
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted ?? colors.background,
    borderLeftWidth: 2,
    borderLeftColor: colors.brand,
  },
  quoteText: { fontSize: fontSize.caption, color: colors.textSecondary },
  stickerWrap: { width: 140, height: 140 },
  stickerImage: { width: 140, height: 140 },
  bigEmojiWrap: { paddingVertical: spacing.xs },
  bigEmojiText: { fontSize: 40, lineHeight: 48 },
  failedRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minHeight: 28 },
  failedLabel: { fontSize: fontSize.caption, color: colors.danger },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: 3 },
  avatarSpacer: { width: 30 },
  metaRowMine: { justifyContent: "flex-end" },
  readReceipt: { fontSize: 10, color: colors.textTertiary },
  readReceiptRead: { color: colors.brand },
  typingRow: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  typingText: { fontSize: fontSize.caption, color: colors.textTertiary },
  replyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.brandSoft,
  },
  replyChipText: { flex: 1, fontSize: fontSize.caption, color: colors.brandInk },
  replyChipClose: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  });
}
