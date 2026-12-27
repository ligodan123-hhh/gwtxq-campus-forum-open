import { AppIcon } from "@/components/AppIcon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type {
  ConversationViewModel,
  NotificationViewModel,
  RelationshipItem,
} from "@/api/types";
import { getApiBaseUrl } from "@/api/client";
import { ActionSheet, type ActionSheetItem } from "@/components/action-sheet";
import { ContactsTab } from "@/components/contacts-tab";
import { ConversationRow } from "@/components/conversation-row";
import { NotificationRow } from "@/components/notification-row";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Toast } from "@/components/ui";
import { confirm } from "@/components/feedback";
import {
  useConversationRequest,
  useConversations,
  useArchivedConversations,
  useMarkNotificationsRead,
  useNotifications,
  useStartConversation,
  useUnreadSummary,
  useUpdateConversation,
} from "@/hooks/queries";
import { useInboxRefresh } from "@/hooks/use-inbox-refresh";
import { privateMessageAccessDenied } from "@/lib/message-integrity";
import { hapticSelection } from "@/lib/haptics";
import { openResolvedTarget, resolveHref } from "@/lib/navigation";
import { fontSize, lineHeight, radius, spacing } from "@/theme/tokens";
import { TAB_BAR_CONTENT_PAD } from "@/components/floating-tab-bar";
import { useColors } from "@/theme/ThemeContext";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Tab = "chat" | "contacts" | "notifications";
type ChatSub = import("../../../lib/message-center").MessageChatFilter;
type NotifSub = import("../../../lib/message-center").MessageNotificationFilter;

const MAIN_TABS: Array<{ key: Tab; label: string }> = [
  { key: "chat", label: "聊天" },
  { key: "contacts", label: "联系人" },
  { key: "notifications", label: "通知" },
];

const CHAT_SUB: Array<{ key: ChatSub; label: string }> = [
  { key: "all", label: "全部" },
  { key: "dm", label: "私聊" },
  { key: "group", label: "群聊" },
  { key: "archived", label: "已归档" },
];

const NOTIF_SUB: Array<{ key: NotifSub; label: string }> = [
  { key: "all", label: "全部" },
  { key: "interactions", label: "互动" },
  { key: "system", label: "系统" },
  { key: "announcements", label: "公告" },
];

/**
 * Messages tab (2.0).
 *
 * Compact header (title + N 条未读) → main tabs (聊天/联系人/通知, each
 * with an unread badge) → chat sub-tabs (全部/私聊/群聊) or notification
 * sub-tabs (全部/互动/系统/公告) → list. An amber "消息请求" pill surfaces
 * pending incoming message requests. A sticky 全部标为已读 bar sits at the
 * bottom of the notifications tab.
 */
export function MessagesScreen() {
  const colors = useColors();
  const styles = useStyles();

  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();

  const [tab, setTab] = useState<Tab>("chat");
  // 通知类推送直达时落在通知 tab（抖音式），而非默认聊天。
  const route = useRoute<{ key: string; name: string; params?: { initialTab?: Tab } }>();
  useEffect(() => {
    const initial = route.params?.initialTab;
    if (initial === "notifications" || initial === "chat" || initial === "contacts") setTab(initial);
  }, [route.params]);
  const [chatSub, setChatSub] = useState<ChatSub>("all");
  const [notifSub, setNotifSub] = useState<NotifSub>("all");
  const [actionTarget, setActionTarget] = useState<ConversationViewModel | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [requestOnly, setRequestOnly] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const actionLock = useRef(false);
  const focused = useIsFocused();

  const conversations = useConversations(focused && tab === "chat");
  const archivedConversations = useArchivedConversations(focused && tab === "chat" && chatSub === "archived");
  const notifications = useNotifications(focused && tab === "notifications");
  const markRead = useMarkNotificationsRead();
  const startConversation = useStartConversation();
  const updateConversation = useUpdateConversation();
  const request = useConversationRequest();
  const unread = useUnreadSummary();
  const refreshInbox = useCallback(() => {
    void unread.refetch({ cancelRefetch: false });
    if (tab === "chat") {
      if (chatSub === "archived") void archivedConversations.refetch({ cancelRefetch: false });
      else void conversations.refetch({ cancelRefetch: false });
    }
    if (tab === "notifications") void notifications.refetch({ cancelRefetch: false });
  }, [tab, chatSub, unread.refetch, conversations.refetch, archivedConversations.refetch, notifications.refetch]);
  useInboxRefresh(refreshInbox);

  const allConversations = useMemo(
    () => conversations.data ?? [],
    [conversations.data],
  );
  useEffect(() => {
    if (actionTarget && !allConversations.some(item => item.id === actionTarget.id) && !archivedConversations.data?.some(item => item.id === actionTarget.id)) setActionTarget(null);
  }, [actionTarget, allConversations, archivedConversations.data]);

  const pendingRequests = useMemo(
    () =>
      allConversations.filter(
        (c) => c.requestStatus === "pending" && c.requestDirection === "incoming",
      ),
    [allConversations],
  );

  const displayedConversations = useMemo(() => {
    let list = (chatSub === "archived" ? archivedConversations.data ?? [] : allConversations).slice();
    if (chatSub === "dm" || chatSub === "group") list = list.filter((c) => c.type === chatSub);
    if (requestOnly && chatSub !== "archived") list = list.filter(c => c.requestStatus === "pending" && c.requestDirection === "incoming");
    return list.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        const at = a.latestMessage ? new Date(a.latestMessage.createdAt).getTime() : 0;
        const bt = b.latestMessage ? new Date(b.latestMessage.createdAt).getTime() : 0;
        return bt - at;
      });
  }, [allConversations, archivedConversations.data, chatSub, requestOnly]);

  const allNotifications = useMemo(
    () => [...new Map((notifications.data?.pages.flatMap((p) => p.items) ?? []).map(item => [item.id, item])).values()],
    [notifications.data],
  );

  const visibleNotifications = useMemo(() => {
    if (notifSub === "all") return allNotifications;
    return allNotifications.filter((n) => n.category === notifSub);
  }, [allNotifications, notifSub]);

  const unreadChat = unread.data?.chat ?? 0;
  const unreadNotifications = unread.data?.notifications ?? 0;
  const unreadTotal = unread.data?.total ?? 0;

  const tabBadges: Record<Tab, number> = {
    chat: unreadChat,
    contacts: 0,
    notifications: unreadNotifications,
  };

  const openConversation = useCallback(
    (conversation: ConversationViewModel) =>
      navigation.navigate("Conversation", {
        conversationId: conversation.id,
        title: conversation.title,
      }),
    [navigation],
  );

  const openNotification = useCallback(
    async (item: NotificationViewModel) => {
      const href = item.target?.href;
      const target = resolveHref(href);
      try {
        if (target) openResolvedTarget(navigation, target);
        else if (href && (/^\/announcements\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i.test(href) || /^\/settings\/safety(?:\?tab=(?:reports|status)(?:&action=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?)?$/i.test(href))) {
          await Linking.openURL(`${getApiBaseUrl()}${href}`);
        } else {
          // 已删除目标（如被删评论）没有详情页：先标已读，再用通知正文作提示，与网页端一致。
          if (!item.readAt) markRead.mutate({ id: item.id }, {
            onError: error => setToast(error instanceof Error ? error.message : "通知已读状态保存失败，请重试。"),
          });
          setToast(item.body?.trim() ? item.body : "这条通知暂无可打开的详情。");
          return;
        }
      } catch (error) {
        setToast(error instanceof Error ? error.message : "通知详情打开失败，请重试。");
        return;
      }
      if (!item.readAt) markRead.mutate({ id: item.id }, {
        onError: error => setToast(error instanceof Error ? error.message : "通知已读状态保存失败，请重试。"),
      });
    },
    [navigation, markRead],
  );

  const changeConversation = useCallback(async (conversation: ConversationViewModel, input: { pinned?: boolean; muted?: boolean; archived?: boolean }) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setActionBusy(true);
    try {
      if (input.archived && !await confirm({ title: "归档这段会话？", message: "会话将从聊天列表隐藏，历史消息保留。收到新消息时会重新显示。", confirmLabel: "归档会话" })) return;
      await updateConversation.mutateAsync({ conversationId: conversation.id, ...input });
      setToast(input.archived !== undefined ? input.archived ? "会话已归档" : "会话已恢复" : input.pinned !== undefined ? input.pinned ? "会话已置顶" : "已取消置顶" : input.muted ? "已开启免打扰" : "已取消免打扰");
      hapticSelection();
    } catch (error) {
      setToast(error instanceof Error ? error.message : "会话设置保存失败，请重试。");
    } finally { actionLock.current = false; setActionBusy(false); }
  }, [updateConversation]);

  const handleRequest = useCallback(async (conversation: ConversationViewModel, action: "accept" | "reject") => {
    if (actionLock.current) return;
    actionLock.current = true;
    setActionBusy(true);
    try {
      if (action === "reject" && !await confirm({ title: "拒绝消息请求？", message: "拒绝后这次会话将关闭，对方不能继续发送消息。", confirmLabel: "拒绝请求", danger: true })) return;
      await request.mutateAsync({ conversationId: conversation.id, action, actingAccountId: conversation.actingAccountId });
      setToast(action === "accept" ? "已接受消息请求，可以继续聊天" : "已拒绝消息请求");
    } catch (error) { setToast(error instanceof Error ? error.message : "消息请求处理失败，请重试。"); }
    finally { actionLock.current = false; setActionBusy(false); }
  }, [request]);

  const handlePickContact = useCallback(
    async (contact: RelationshipItem) => {
      try {
        const res = await startConversation.mutateAsync(contact.userId);
        navigation.navigate("Conversation", {
          conversationId: res.id,
          title: contact.nickname,
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "对方的隐私设置可能暂时不允许陌生人私信。";
        setToast(message);
      }
    },
    [navigation, startConversation],
  );

  /* ------------------------------------------------------------ action sheet */
  const actionItems: ActionSheetItem[] = actionTarget
    ? [
        ...(actionTarget.requestStatus === "pending" && actionTarget.requestDirection === "incoming" ? [
          { key: "accept", label: "接受消息请求", icon: "checkmark-circle-outline" as const, onSelect: () => { void handleRequest(actionTarget, "accept"); } },
          { key: "reject", label: "拒绝消息请求", icon: "close-circle-outline" as const, danger: true, onSelect: () => { void handleRequest(actionTarget, "reject"); } },
        ] : []),
        {
          key: "pin",
          label: actionTarget.pinned ? "取消置顶" : "置顶",
          icon: "pin-outline",
          onSelect: () => { void changeConversation(actionTarget, { pinned: !actionTarget.pinned }); },
        },
        {
          key: "mute",
          label: actionTarget.muted ? "取消免打扰" : "免打扰",
          icon: actionTarget.muted
            ? "notifications-outline"
            : "notifications-off-outline",
          onSelect: () => { void changeConversation(actionTarget, { muted: !actionTarget.muted }); },
        },
        {
          key: "archive",
          label: chatSub === "archived" ? "恢复会话" : "归档会话",
          description: chatSub === "archived" ? "回到聊天列表，保留历史消息" : "从列表隐藏，保留历史消息",
          icon: "archive-outline",
          onSelect: () => { void changeConversation(actionTarget, { archived: chatSub !== "archived" }); },
        },
      ]
    : [];

  const isLoading =
    (tab === "chat" && (chatSub === "archived" ? archivedConversations.isLoading : conversations.isLoading)) ||
    (tab === "notifications" && notifications.isLoading);
  const isError =
    tab === "chat"
      ? (chatSub === "archived" ? archivedConversations.isError && !archivedConversations.data : conversations.isError && (!conversations.data || privateMessageAccessDenied(conversations.error)))
      : tab === "notifications"
        ? notifications.isError && (!notifications.data || privateMessageAccessDenied(notifications.error))
        : false;
  const refreshError = tab === "chat" ? (chatSub === "archived" ? archivedConversations.error : conversations.error) : tab === "notifications" ? notifications.error : unread.error;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.headerTitle}>消息</Text>
        {unreadTotal > 0 ? (
          <Text style={styles.headerUnread}>{unreadTotal > 99 ? "99+" : unreadTotal} 条未读</Text>
        ) : null}
      </View>

      {/* Main tabs */}
      <View style={styles.mainTabs}>
        {MAIN_TABS.map((t) => {
          const active = tab === t.key;
          const badge = tabBadges[t.key];
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                setTab(t.key);
                hapticSelection();
              }}
              style={styles.mainTab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.mainTabLabel, active && styles.mainTabLabelActive]}>
                {t.label}
              </Text>
              {badge > 0 ? (
                <View style={styles.mainTabBadge}>
                  <Text style={styles.mainTabBadgeText}>
                    {badge > 99 ? "99+" : badge}
                  </Text>
                </View>
              ) : null}
              {active ? <View style={styles.mainTabUnderline} /> : null}
            </Pressable>
          );
        })}
      </View>

      {/* Sub-tabs */}
      {tab !== "contacts" ? (
        <View style={styles.subTabsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.subTabsContent}
          >
            {(tab === "chat" ? CHAT_SUB : NOTIF_SUB).map((s) => {
              const active = (tab === "chat" ? chatSub : notifSub) === s.key;
              const count =
                tab === "chat"
                  ? s.key === "all"
                    ? allConversations.length
                    : s.key === "archived"
                      ? archivedConversations.data?.length ?? 0
                      : s.key === "group"
                        ? allConversations.filter((c) => c.type === "group").length
                        : allConversations.filter((c) => c.type === "dm").length
                  : s.key === "all"
                    ? unreadNotifications
                    : (unread.data?.notificationByCategory?.[s.key as "interactions" | "announcements" | "system"] ?? 0);
              return (
                <Pressable
                  key={s.key}
                  onPress={() => {
                    if (tab === "chat") {
                      setRequestOnly(false);
                      setChatSub(s.key as ChatSub);
                    } else {
                      setNotifSub(s.key as NotifSub);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.subTab,
                    active && styles.subTabActive,
                    pressed && !active && styles.subTabPressed,
                  ]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[styles.subTabLabel, active && styles.subTabLabelActive]}
                  >
                    {s.label}
                  </Text>
                  {typeof count === "number" && count > 0 ? (
                    <Text style={[styles.subTabCount, active && styles.subTabCountActive]}>
                      {count}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Body */}
      {refreshError && !isError ? (
        <Pressable onPress={refreshInbox} style={styles.refreshError} accessibilityRole="button">
          <Text style={styles.refreshErrorText}>{refreshError instanceof Error ? refreshError.message : "消息刷新失败"} · 点击重试</Text>
        </Pressable>
      ) : null}
      {tab === "contacts" ? (
        <ContactsTab
          onPick={handlePickContact}
          busyId={startConversation.isPending ? startConversation.variables : null}
        />
      ) : isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState
          message={refreshError instanceof Error ? refreshError.message : "消息加载失败，请重试。"}
          onRetry={() => {
            if (tab === "chat") void conversations.refetch();
            else void notifications.refetch();
          }}
        />
      ) : tab === "chat" ? (
        <FlatList
          data={displayedConversations}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <ConversationRow
              conversation={item}
              onPress={() => openConversation(item)}
              onMore={() => setActionTarget(item)}
              moreDisabled={actionBusy}
            />
          )}
          refreshControl={
            <RefreshControl
              refreshing={conversations.isRefetching}
              onRefresh={refreshInbox}
              tintColor={colors.brand}
            />
          }
          ListHeaderComponent={
            pendingRequests.length > 0 || requestOnly ? (
              <Pressable
                style={styles.requestPill}
                onPress={() => { setChatSub("all"); setRequestOnly(value => !value); }}
                accessibilityRole="button"
              >
                <View style={styles.requestIcon}>
                  <AppIcon name="chatbubbles" size={16} color={colors.textInverse} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.requestTitle}>
                    {requestOnly ? "返回全部聊天" : `${pendingRequests.length} 条消息请求`}
                  </Text>
                  <Text style={styles.requestSub}>
                    {requestOnly ? "点击会话查看内容，再决定是否接受" : "来自尚未建立联系的同学，先看看再决定"}
                  </Text>
                </View>
                <AppIcon name="chevron-forward" size={16} color={colors.textTertiary} />
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              icon="chatbubbles-outline"
              title={chatSub === "archived" ? "暂无已归档会话" : requestOnly ? "暂无待处理的消息请求" : "还没有消息"}
              description={chatSub === "archived" ? "归档的聊天会集中保留在这里，可随时恢复。" : requestOnly ? "收到新的请求时会出现在这里。" : "收到私信或群聊消息时会出现在这里。"}
            />
          }
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + TAB_BAR_CONTENT_PAD }]}
        />
      ) : (
        <>
          <FlatList
            data={visibleNotifications}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <NotificationRow item={item} onPress={() => openNotification(item)} />
            )}
            refreshControl={
              <RefreshControl
                refreshing={notifications.isRefetching}
                onRefresh={refreshInbox}
                tintColor={colors.brand}
              />
            }
            onEndReached={() => { if (notifications.hasNextPage && !notifications.isFetching) void notifications.fetchNextPage({ cancelRefetch: false }); }}
            onEndReachedThreshold={0.35}
            ListFooterComponent={notifications.isFetchNextPageError ? (
              <Pressable onPress={() => { void notifications.fetchNextPage(); }} style={styles.refreshError} accessibilityRole="button">
                <Text style={styles.refreshErrorText}>更多通知加载失败，点击重试</Text>
              </Pressable>
            ) : null}
            ListEmptyComponent={
              <EmptyState
                icon="notifications-outline"
                title="暂无通知"
                description="校园互动会在这里更新。"
              />
            }
            contentContainerStyle={[styles.listContent, { gap: spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CONTENT_PAD + 64 }]}
          />
          <View style={[styles.readAllBar, { bottom: insets.bottom + 88 }]}>
            <Pressable
              onPress={() => markRead.mutate({ all: true }, { onError: error => setToast(error instanceof Error ? error.message : "已读状态保存失败，请重试。") })}
              disabled={markRead.isPending || unreadNotifications === 0}
              accessibilityState={{ disabled: markRead.isPending || unreadNotifications === 0 }}
              style={({ pressed }) => [styles.readAllBtn, pressed && styles.readAllBtnPressed]}
              accessibilityRole="button"
            >
              <Text style={styles.readAllText}>{markRead.isPending ? "正在标为已读…" : "全部标为已读"}</Text>
            </Pressable>
          </View>
        </>
      )}

      <ActionSheet
        visible={Boolean(actionTarget) && (allConversations.some(item => item.id === actionTarget?.id) || Boolean(archivedConversations.data?.some(item => item.id === actionTarget?.id)))}
        onClose={() => setActionTarget(null)}
        title={(allConversations.find(item => item.id === actionTarget?.id) ?? archivedConversations.data?.find(item => item.id === actionTarget?.id))?.title}
        items={actionItems}
      />
      <Toast visible={Boolean(toast)} message={toast ?? ""} onDismiss={() => setToast(null)} />
    </View>
  );
}

function useStyles() {
  const colors = useColors();
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  refreshError: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, minHeight: 44, justifyContent: "center" },
  refreshErrorText: { color: colors.danger, fontSize: fontSize.caption },
  header: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  headerTitle: {
    fontSize: fontSize.h1,
    lineHeight: lineHeight.h1,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.5,
  },
  headerUnread: {
    fontSize: fontSize.caption,
    fontWeight: "600",
    color: colors.danger,
    paddingBottom: 2,
  },
  mainTabs: {
    flexDirection: "row",
    paddingHorizontal: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSoft,
  },
  mainTab: {
    minHeight: 44,
    flex: 1,
    minWidth: 0,
    paddingBottom: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
  },
  mainTabLabel: {
    fontSize: fontSize.body,
    fontWeight: "500",
    color: colors.textTertiary,
  },
  mainTabLabelActive: { fontWeight: "800", color: colors.text },
  mainTabBadge: {
    minWidth: 20,
    minHeight: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  mainTabBadgeText: {
    color: colors.textInverse,
    fontSize: fontSize.badge,
    fontWeight: "700",
  },
  mainTabUnderline: {
    position: "absolute",
    bottom: 0,
    left: "50%",
    marginLeft: -10,
    width: 20,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.brand,
  },
  subTabsWrap: { paddingVertical: spacing.sm },
  subTabsContent: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  subTab: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  subTabActive: { backgroundColor: colors.brand },
  subTabPressed: { opacity: 0.85 },
  subTabLabel: { fontSize: fontSize.footnote, color: colors.textSecondary, fontWeight: "500" },
  subTabLabelActive: { color: colors.textInverse, fontWeight: "700" },
  subTabCount: { fontSize: fontSize.badge, color: colors.textTertiary },
  subTabCountActive: { color: colors.textInverse, opacity: 0.9 },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: 120 },
  requestPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.accentAmberBg,
    borderRadius: radius.lg,
  },
  requestIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.warning,
    alignItems: "center",
    justifyContent: "center",
  },
  requestTitle: { fontSize: fontSize.footnote, fontWeight: "700", color: colors.accentAmberFg },
  requestSub: { marginTop: 1, fontSize: fontSize.caption, color: colors.textSecondary },
  readAllBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.background,
  },
  readAllBtn: {
    width: "100%",
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  readAllBtnPressed: { backgroundColor: colors.surfaceMuted },
  readAllText: { fontSize: fontSize.body, fontWeight: "600", color: colors.textSecondary },
  });
}
