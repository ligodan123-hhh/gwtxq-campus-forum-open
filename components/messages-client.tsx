"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CircleSlash,
  Flag,
  Heart,
  Images,
  Megaphone,
  MessageSquareText,
  MoreHorizontal,
  Pin,
  AtSign,
  PinOff,
  Reply,
  Search,
  Send,
  SmilePlus,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

import { MediaGallery } from "@/components/media-gallery";
import { ContactDirectory } from "@/components/contact-directory";
import { IdentityMark } from "@/components/identity-mark";
import {
  MessageCenterNavigation,
  type MessageNotificationFilter,
  type MessageCenterSection,
} from "@/components/message-center-navigation";
import { MessageCenterView } from "@/components/message-center-view";
import { MessageSectionPanel } from "@/components/message-section-panel";
import { MediaUploader } from "@/components/media-uploader";
import { MobileShell } from "@/components/mobile-shell";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { ConversationRow } from "@/components/conversation-row";
import { CollaborationContextCard } from "@/components/collaboration-context-card";
import { CollaborationStatusMessage } from "@/components/collaboration-status-message";
import { CircleAvatar } from "@/components/circle-avatar";
import { ContentCardMessage } from "@/components/content-card-message";
import { MessageBubble } from "@/components/message-bubble";
import { MessageNotificationItem } from "@/components/message-notification-item";
import { ProfileAvatarLink } from "@/components/profile-avatar-link";
import {
  ReportFlow,
  type ReportFlowTarget,
} from "@/components/report-flow";
import { UnreadBadge } from "@/components/unread-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAutoDismissNotice } from "@/hooks/use-auto-dismiss-notice";
import { useMockStore } from "@/hooks/use-mock-store";
import { useMessageCenterSection } from "@/hooks/use-message-center-section";
import {
  getCircleFromStore,
  getNotificationsForUser,
  getRemarkDisplay,
  getUnreadSummary,
  isCircleAdmin,
  isCircleOwner,
  type MockChatTab,
  type MockConversation,
  type MockNotification,
  type MockNotificationCategory,
  type MockReportTargetType,
} from "@/lib/mock-store";
import { cn } from "@/lib/utils";
import { formatRelativeTime } from "@/lib/utils";
import { getPostIdDetailHref } from "@/lib/post-routes";
import type { MediaAsset } from "@/lib/media-types";
import { resolveMockNotificationTarget } from "@/lib/notification-target";
import { inferSocialNotificationEvent } from "@/lib/notification-presentation";
import { getAllUsers } from "@/lib/mock-data";
import {
  identityMarkFromVerificationRecords,
} from "@/lib/identity-recognition";
import {
  createConversationViewModel,
  normalizeNotificationFilter,
  type MessageTaskCardViewModel,
} from "@/lib/message-center";
import type { NetworkContactViewModel } from "@/lib/network";
import type { CollaborationSummaryViewModel } from "@/lib/workflow-view-model";

type ChatTab = MockChatTab | "all" | "system" | "archived";

function getTabFromQuery(value: string | null): ChatTab {
  if (value === "dm" || value === "group" || value === "system" || value === "archived") return value;
  return "all";
}

function groupSourceHref(targetId: string) {
  return targetId.startsWith("buddy-") ? "/circles/buddy" : `/circles/${targetId}`;
}

const collaborationTypeLabels = {
  market: "闲置流转",
  errand: "校园即时互助",
  skills: "技能预约",
  buddy: "搭子活动",
  lost: "失物互助",
} as const;

function mockCollaborationSummary(
  task: MessageTaskCardViewModel,
): CollaborationSummaryViewModel {
  const visiblePhase =
    task.visiblePhase ??
    (/完成|结束|取消|未被/.test(task.status)
      ? "finished"
      : /等待|待/.test(task.status)
        ? "waiting"
        : "collaborating");
  const phaseCopy = {
    market: {
      waiting: ["等待卖家回应", "可以先在聊天中确认商品状态和见面地点。"],
      collaborating: ["当面交付协商中", "在聊天中确认见面时间，线下核对后再完成。"],
      finished: ["本次流转已结束", "记录已保留，可在任务中心回顾。"],
    },
    errand: {
      waiting: ["等待同学接单", "任务尚未开始，可继续补充校园地标信息。"],
      collaborating: ["校园即时互助进行中", "在聊天中确认帮助方式和公共交接地点，完成后由响应者提交。"],
      finished: ["校园互助已结束", "记录已保留，可在任务中心回顾。"],
    },
    skills: {
      waiting: ["等待服务者回应", "可以先在聊天中确认期望时间和服务内容。"],
      collaborating: ["预约协作中", "双方在聊天中确认安排，完成后再相互确认。"],
      finished: ["本次预约已结束", "记录已保留，可在任务中心回顾。"],
    },
    buddy: {
      waiting: ["等待小队回应", "可以先在聊天中确认时间和集合地点。"],
      collaborating: ["搭子小队协作中", "在聊天中同步安排，活动结束后由成员分别确认。"],
      finished: ["本次活动已结束", "小队记录已保留，可在任务中心回顾。"],
    },
    lost: {
      waiting: ["等待发布者核对", "请在聊天中保护好核对信息，不公开敏感特征。"],
      collaborating: ["核对交接中", "在聊天中约定安全的校园交接地点。"],
      finished: ["本次互助已结束", "记录已保留，可在任务中心回顾。"],
    },
  } as const;
  const [statusLabel, nextStep] = phaseCopy[task.taskType][visiblePhase];
  return {
    workflowId: task.workflowId ?? task.taskId,
    conversationId: null,
    type: task.taskType,
    typeLabel: collaborationTypeLabels[task.taskType],
    title: task.title,
    visiblePhase,
    statusLabel,
    nextStep: task.nextStep ?? nextStep,
    primaryAction: null,
    place: task.place ?? "",
    dueAt: task.dueAt ?? null,
    detailHref: task.href,
    conversationHref: null,
  };
}

function NoticeThumb({ type }: { type: MockNotificationCategory }) {
  const Icon = type === "likes" ? Heart : type === "comments" ? MessageSquareText : type === "follows" ? UserPlus : Megaphone;

  return (
    <span
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-[14px] border shadow-cardA",
        type === "likes" && "bg-[var(--tint-coral)] text-[#c75847] border-[var(--tint-coral-border)]",
        type === "comments" && "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border-[var(--tint-teal-border)]",
        type === "follows" && "bg-[var(--tint-gold)] text-[#b8861f] border-[var(--tint-gold-border)]",
        type === "system" && "bg-[var(--tint-ink)] text-[#3f5158] border-[var(--tint-ink-border)]",
      )}
    >
      <Icon className="size-6" />
    </span>
  );
}

function mockNotificationCategoryLabel(category: MockNotificationCategory) {
  if (category === "likes" || category === "comments" || category === "follows")
    return "互动";
  if (category === "announcements") return "公告";
  return "系统";
}

function mockNotificationPresentation(item: MockNotification) {
  return inferSocialNotificationEvent({
    eventKey: item.eventKey,
    category: item.category,
    title: item.action,
    body: item.commentText,
    subtype: item.subtype,
  });
}

function MessageCenterSearch({
  value,
  label,
  placeholder,
  onChange,
}: {
  value: string;
  label: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative block">
      <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={value}
        aria-label={label}
        placeholder={placeholder}
        className="h-12 rounded-full border-border/70 bg-secondary/40 pl-11 text-[15px]"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function MessagesClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    section: messageSection,
    selectSection: syncMessageSection,
    visited: visitedSections,
  } = useMessageCenterSection(
    searchParams.get("mode"),
    searchParams.get("type"),
  );
  const {
    state,
    toggleFollow,
    sendMessage,
    deleteConversation,
    clearConversation,
    blockUser,
    createOrOpenConversation,
    createOrOpenGroupConversation,
    addReportRecord,
    markNotificationRead,
    markAllNotificationsRead,
    markAllMessagesRead,
    replyToNotification,
    setConversationUnread,
    toggleConversationPinned,
    toggleConversationMuted,
    setUserRemark,
    clearUserRemark,
    setContactPinned,
    registerMediaAssets,
  } = useMockStore();
  const [activeTab, setActiveTab] = useState<ChatTab>("all");
  const selectedId = searchParams.get("conversation");
  const [activeNoticeType, setActiveNoticeType] = useState<MockNotificationCategory | null>(null);
  const [notificationFilter, setNotificationFilter] = useState<MessageNotificationFilter>("all");
  const [selectedNoticeId, setSelectedNoticeId] = useState<string | null>(null);
  const [conversationMenuId, setConversationMenuId] = useState<string | null>(null);
  const [noticeMenuId, setNoticeMenuId] = useState<string | null>(null);
  const [remarkTargetId, setRemarkTargetId] = useState<string | null>(null);
  const [replyingNoticeId, setReplyingNoticeId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [remarkDraft, setRemarkDraft] = useState("");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [messageAssets, setMessageAssets] = useState<MediaAsset[]>([]);
  const [showEmoji, setShowEmoji] = useState(false);
  const [replyToMessageId, setReplyToMessageId] = useState<string | undefined>();
  const [messageMenuId, setMessageMenuId] = useState<string | null>(null);
  const [messageSearchConversationId, setMessageSearchConversationId] = useState<string | null>(null);
  const [messageSearchQuery, setMessageSearchQuery] = useState("");
  const [sharedMediaConversationId, setSharedMediaConversationId] = useState<string | null>(null);
  const allUsers = useMemo(() => getAllUsers(), []);
  const identityForUser = useCallback((userId?: string) => {
    if (!userId) return null;
    const user = allUsers.find((item) => item.id === userId);
    return identityMarkFromVerificationRecords(
      userId,
      user?.identityVerifications,
      user?.campusAccessStatus,
    );
  }, [allUsers]);
  const mockContacts = useMemo<NetworkContactViewModel[]>(() => {
    return state.followingIds.flatMap((userId) => {
      const user = allUsers.find((item) => item.id === userId);
      if (!user || userId === state.profile.id) return [];
      if (
        state.blockedUserIds.includes(userId) ||
        state.viewerStateByUser[userId]?.blockedUserIds.includes(
          state.profile.id,
        )
      ) {
        return [];
      }
      const preference = state.userRemarks[userId];
      const remarkName = preference?.remarkName?.trim() ?? "";
      const nickname =
        user.profile.nickname || user.profile.handle || userId;
      const displayName = remarkName || nickname;
      const identityMark =
        identityMarkFromVerificationRecords(
          userId,
          user.identityVerifications,
          user.campusAccessStatus,
        );
      return [
        {
          accountId: `mock-account-${userId}`,
          userId,
          handle: (user.profile.handle || userId).replace(/^@/, ""),
          nickname,
          displayName,
          remarkName,
          initials: user.profile.initials,
          bio: user.profile.bio,
          avatarUrl: null,
          identityStatus: user.campusAccessStatus ?? "unverified",
          identityMark,
          relationship: state.followers.includes(userId)
            ? "mutual"
            : "following",
          pinned: preference?.pinned ?? false,
          sortName: displayName,
          conversationId:
            state.conversations.find(
              (item) => item.tab === "dm" && item.targetId === userId,
            )?.id ?? null,
        } satisfies NetworkContactViewModel,
      ];
    });
  }, [allUsers, state]);
  const currentUserInitial =
    state.profile.name?.slice(0, 1) || state.profile.handle?.slice(0, 1) || "我";
  const [notice, setNotice] = useAutoDismissNotice();
  const [dialog, setDialog] = useState<{
    title: string;
    description: string;
    action?: "clear" | "delete" | "block";
    conversationId?: string;
  } | null>(null);
  const [reportContext, setReportContext] = useState<{
    target: ReportFlowTarget;
    recordTargetType: MockReportTargetType;
    notificationId?: string;
  } | null>(null);
  const [pendingBlockUser, setPendingBlockUser] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const notifications = useMemo(() => getNotificationsForUser(state), [state]);

  useEffect(() => {
    const mode = searchParams.get("mode");

    if (mode === "chat" || mode === "contacts" || mode === "notifications") {
      setActiveNoticeType(null);
      setActiveTab((current) => (current === "system" ? "all" : current));
    }
  }, [searchParams]);

  useEffect(() => {
    const requestedType = searchParams.get("type");
    const user = searchParams.get("user");
    const circle = searchParams.get("circle");
    const conversation = searchParams.get("conversation");

    if (!requestedType && !user && !circle && !conversation) {
      return;
    }

    if (conversation) {
      const requestedConversation = state.conversations.find(
        (item) => item.id === conversation,
      );
      if (requestedConversation) {
        setActiveTab(requestedConversation.tab);
        setActiveNoticeType(null);
      }
      return;
    }

    const queryTab = getTabFromQuery(requestedType);

    setActiveTab(queryTab);
    setActiveNoticeType(null);
    if (queryTab === "dm" && user) {
      if (state.blockedUserIds.includes(user)) {
        setNotice("已拉黑的用户不会打开私信会话，可在设置里解除。");
        router.replace("/messages?mode=chat");
        return;
      }

      const conversationId =
        state.conversations.find(
          (item) => item.tab === "dm" && item.targetId === user,
        )?.id ?? createOrOpenConversation(user);
      router.replace(
        `/messages?mode=chat&conversation=${encodeURIComponent(conversationId)}`,
      );
      return;
    }

    if (queryTab === "group" && circle) {
      const conversationId =
        state.conversations.find(
          (item) => item.tab === "group" && item.targetId === circle,
        )?.id ?? createOrOpenGroupConversation(circle);
      router.replace(
        `/messages?mode=chat&conversation=${encodeURIComponent(conversationId)}`,
      );
    }
  }, [createOrOpenConversation, createOrOpenGroupConversation, router, searchParams, state.blockedUserIds, state.conversations]);

  const filteredConversations = useMemo(() => {
    const keyword = query.trim().toLowerCase();

    return state.conversations
      .map((item, order) => ({ item, order }))
      .filter(({ item }) => {
        if (activeTab === "system") return false;
        if (activeTab !== "all" && item.tab !== activeTab) return false;
        if (item.tab === "dm" && (item.blocked || state.blockedUserIds.includes(item.targetId))) return false;
        if (!keyword) return true;

        const display =
          item.tab === "dm"
            ? getRemarkDisplay(state, item.targetId, item.name)
            : null;
        return [
          display?.displayName,
          display?.secondaryName,
          item.name,
          item.meta,
          item.lastMessage,
          item.status,
        ]
          .join(" ")
          .toLowerCase()
          .includes(keyword);
      })
      .sort((a, b) => {
        const pinDelta =
          Number(Boolean(b.item.pinned)) - Number(Boolean(a.item.pinned));
        if (pinDelta) return pinDelta;
        const aTime = Date.parse(
          a.item.messages.at(-1)?.createdAtIso ?? "",
        );
        const bTime = Date.parse(
          b.item.messages.at(-1)?.createdAtIso ?? "",
        );
        if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
          return bTime - aTime;
        }
        return a.order - b.order;
      })
      .map(({ item }) => item);
  }, [activeTab, query, state.blockedUserIds, state.conversations]);

  const filteredAllNotices = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const notices = notifications.filter(
      (item) =>
        notificationFilter === "all" ||
        normalizeNotificationFilter(item.category) === notificationFilter,
    );

    if (!keyword) return notices;

    return notices.filter((item) =>
      [item.actorName, item.action, item.postTitle, item.commentText, item.replyText, item.time]
        .join(" ")
        .toLowerCase()
        .includes(keyword),
    );
  }, [notificationFilter, notifications, query]);

  const activeConversation = selectedId
    ? state.conversations.find(
        (item) =>
          item.id === selectedId &&
          activeTab !== "system" &&
          (activeTab === "all" || item.tab === activeTab) &&
          !(item.tab === "dm" && (item.blocked || state.blockedUserIds.includes(item.targetId))),
      )
    : null;

  const activeNoticeItems = activeNoticeType
    ? notifications.filter((item) => item.category === activeNoticeType)
    : [];

  const menuConversation = conversationMenuId
    ? state.conversations.find((item) => item.id === conversationMenuId) ?? null
    : null;
  const messageSearchConversation = messageSearchConversationId
    ? state.conversations.find((item) => item.id === messageSearchConversationId) ?? null
    : null;
  const sharedMediaConversation = sharedMediaConversationId
    ? state.conversations.find((item) => item.id === sharedMediaConversationId) ?? null
    : null;
  const messageSearchResults = messageSearchConversation
    ? messageSearchConversation.messages.filter((message) =>
        message.text.toLowerCase().includes(messageSearchQuery.trim().toLowerCase()),
      )
    : [];
  const sharedMediaIds = sharedMediaConversation?.messages.flatMap((message) => message.mediaAssetIds ?? []) ?? [];

  const unreadSummary = getUnreadSummary(state);
  const navigationCounts = {
    total: unreadSummary.totalUnread,
    chat: unreadSummary.dmUnread + unreadSummary.groupUnread,
    notifications: unreadSummary.notificationUnread,
    dm: unreadSummary.dmUnread,
    group: unreadSummary.groupUnread,
    notificationByCategory: {
      interactions:
        unreadSummary.notificationByCategory.likes +
        unreadSummary.notificationByCategory.comments +
        unreadSummary.notificationByCategory.follows,
      announcements: unreadSummary.notificationByCategory.announcements,
      system: unreadSummary.notificationByCategory.system,
    },
  };
  const noticeMenuItem = noticeMenuId
    ? notifications.find((item) => item.id === noticeMenuId && item.category === "comments") ?? null
    : null;
  const selectedNotice = selectedNoticeId
    ? notifications.find((item) => item.id === selectedNoticeId) ?? null
    : null;
  const selectedNoticeTarget = selectedNotice
    ? resolveMockNotificationTarget(selectedNotice)
    : null;
  const remarkTargetProfile = remarkTargetId
    ? state.conversations.find((item) => item.tab === "dm" && item.targetId === remarkTargetId)
    : null;
  const remarkTargetName =
    remarkTargetProfile?.name ||
    allUsers.find((item) => item.id === remarkTargetId)?.profile.nickname ||
    state.userRemarks[remarkTargetId ?? ""]?.currentName ||
    "同学";
  const remarkDisplay = remarkTargetId ? getRemarkDisplay(state, remarkTargetId, remarkTargetName) : null;

  function unreadNoticeCount(type?: MockNotificationCategory) {
    return type ? unreadSummary.notificationByCategory[type] : unreadSummary.notificationUnread;
  }

  function closeConversation() {
    router.replace("/messages?mode=chat");
  }

  function selectMessageSection(section: MessageCenterSection) {
    setQuery("");
    if (section === "contacts") {
      setActiveNoticeType(null);
      setActiveTab("all");
      syncMessageSection("contacts");
      return;
    }
    if (section === "chat") {
      setActiveNoticeType(null);
      setActiveTab("all");
      syncMessageSection("chat");
      return;
    }
    setActiveNoticeType(null);
    syncMessageSection("notifications");
  }

  function selectNotificationFilter(filter: MessageNotificationFilter) {
    setActiveNoticeType(null);
    setNotificationFilter(filter);
    syncMessageSection("notifications");
  }

  const displayConversationName = useCallback((conversation: MockConversation) => {
    return conversation.tab === "dm"
      ? getRemarkDisplay(state, conversation.targetId, conversation.name)
      : { displayName: conversation.name, secondaryName: "", hasRemark: false };
  }, [state]);

  const conversationCircleRole = useCallback((conversation: MockConversation) => {
    if (conversation.tab !== "group" || conversation.targetId.startsWith("buddy-")) return "";
    const circle = getCircleFromStore(state, conversation.targetId);
    if (isCircleOwner(circle, state.profile.id)) return "圈主";
    if (isCircleAdmin(circle, state.profile.id)) return "管理员";
    return "";
  }, [state]);

  function displayNoticeActor(item: MockNotification) {
    return item.actorId
      ? getRemarkDisplay(state, item.actorId, item.actorName)
      : { displayName: item.actorName, secondaryName: "", hasRemark: false };
  }

  const openRemarkSheet = useCallback((profileId: string, currentName: string) => {
    const current = getRemarkDisplay(state, profileId, currentName);
    setRemarkTargetId(profileId);
    setRemarkDraft(current.hasRemark ? current.displayName : "");
    setConversationMenuId(null);
  }, [state]);

  const openConversation = useCallback((conversation: MockConversation) => {
    setConversationUnread(conversation.id, 0);
    setNotice("");
    router.push(
      `/messages?mode=chat&conversation=${encodeURIComponent(conversation.id)}`,
    );
  }, [router, setConversationUnread, setNotice]);

  const openContact = useCallback((item: NetworkContactViewModel) => {
    const conversationId = createOrOpenConversation(item.userId);
    setActiveNoticeType(null);
    setActiveTab("dm");
    router.push(
      `/messages?mode=chat&conversation=${encodeURIComponent(conversationId)}`,
    );
  }, [createOrOpenConversation, router]);

  useEffect(() => {
    if (activeConversation && activeConversation.unread > 0) {
      setConversationUnread(activeConversation.id, 0);
    }
  }, [activeConversation, setConversationUnread]);

  function submitMessage() {
    const text = draft.trim();

    if (activeConversation?.closedAt) {
      setNotice("该圈子已关闭，群聊仅保留历史消息。");
      return;
    }

    if ((!text && messageAssets.length === 0) || !activeConversation) {
      setNotice("写点内容，或者添加图片后再发送。");
      return;
    }

    registerMediaAssets(messageAssets);
    sendMessage(activeConversation.id, text, messageAssets.map((asset) => asset.id), replyToMessageId);
    setDraft("");
    setMessageAssets([]);
    setReplyToMessageId(undefined);
    setShowEmoji(false);
    setNotice("消息已发送。");
  }

  function runDialogAction() {
    if (!dialog?.action) {
      setDialog(null);
      return;
    }

    const targetConversation =
      (dialog.conversationId
        ? state.conversations.find((conversation) => conversation.id === dialog.conversationId)
        : activeConversation) ?? null;

    if (!targetConversation) {
      setDialog(null);
      return;
    }

    if (dialog.action === "clear") {
      clearConversation(targetConversation.id);
    setNotice("会话记录已清空。");
    }

    if (dialog.action === "delete") {
      deleteConversation(targetConversation.id);
      if (selectedId === targetConversation.id) {
        closeConversation();
      }
      setConversationMenuId(null);
      setNotice("会话已从列表隐藏；不影响关注、拉黑或圈子关系。");
    }

    if (dialog.action === "block") {
      if (targetConversation.tab === "dm") {
        blockUser(targetConversation.targetId);
        setNotice("已拉黑该用户。可在设置页黑名单管理中解除。");
      } else {
        setNotice("圈子群聊与圈子绑定。如需退出，请到圈子详情退出圈子。");
      }
      if (selectedId === targetConversation.id) {
        closeConversation();
      }
      setConversationMenuId(null);
    }

    setDialog(null);
  }

  const submitNoticeReply = useCallback((item: MockNotification) => {
    const text = replyDraft.trim();

    if (!text) {
      setNotice("回复内容不能为空。");
      return;
    }

    replyToNotification(item.id, text);
    setReplyingNoticeId(null);
    setReplyDraft("");
    setNotice(`已回复 ${item.actorName}。`);
  }, [replyDraft, replyToNotification, setNotice]);

  function saveRemark() {
    if (!remarkTargetId) return;
    const nextRemark = remarkDraft.trim();

    if (!nextRemark) {
      setNotice("备注名不能为空；也可以选择清除备注。");
      return;
    }

    setUserRemark(remarkTargetId, nextRemark, remarkTargetName);
    setRemarkTargetId(null);
    setRemarkDraft("");
    setNotice("备注名已保存。");
  }

  function clearRemark() {
    if (!remarkTargetId) return;
    clearUserRemark(remarkTargetId);
    setRemarkTargetId(null);
    setRemarkDraft("");
    setNotice("备注名已清除。");
  }

  // Section visibility changes must not rebuild unchanged lists or their handlers.
  const contactsContent = useMemo(() => (
    <ContactDirectory
      items={mockContacts}
      onOpen={openContact}
      onTogglePin={(item) => {
        setContactPinned(item.userId, !item.pinned, item.nickname);
        setNotice(item.pinned ? "已取消置顶联系人。" : "已置顶联系人。");
      }}
      onEditRemark={(item) => openRemarkSheet(item.userId, item.nickname)}
    />
  ), [mockContacts, openContact, openRemarkSheet, setContactPinned, setNotice]);

  const notificationsContent = useMemo(() => (
    <section className="grid gap-4">
      <MessageCenterSearch
        value={query}
        label="搜索通知"
        placeholder="搜索通知、同学或帖子"
        onChange={setQuery}
      />
      <div className="grid gap-3">
        <div className="flex min-w-0 items-center justify-between gap-3 px-1">
          <div className="min-w-0">
            <h2 className="text-lg font-black">互动记录</h2>
            <p className="mt-1 text-xs text-muted-foreground">已读后仍会保留，方便之后回看。</p>
          </div>
          <Button type="button" size="sm" variant="secondary" className="shrink-0 rounded-full" onClick={() => {
            markAllMessagesRead();
            setNotice("聊天和通知已全部标为已读，历史记录仍会保留。");
          }} disabled={unreadSummary.totalUnread === 0}>
            <CheckCheck className="size-4" />
            全部标为已读
          </Button>
        </div>

        <div className="grid gap-0 rounded-[24px] bg-card shadow-[var(--card-shadow)]">
          {filteredAllNotices.length > 0 ? (
            filteredAllNotices.slice(0, 8).map((item, index) => (
              <MessageNotificationItem
                key={item.id}
                notificationId={item.id}
                read={item.read}
                divided={index > 0}
                avatar={<NoticeThumb type={item.category} />}
                actorLabel={item.actorName}
                actorHref={item.actorId ? `/profile/${item.actorId}` : undefined}
                categoryLabel={item.actorId ? undefined : mockNotificationCategoryLabel(item.category)}
                actionLabel={mockNotificationPresentation(item)?.actionText}
                title={item.actorId ? undefined : item.action}
                content={mockNotificationPresentation(item)?.previewText ?? (item.actorId ? undefined : item.commentText || item.postTitle || "查看完整通知详情。")}
                replyText={item.replyText}
                timeLabel={item.time}
                targetLabel={item.actorId ? undefined : resolveMockNotificationTarget(item)?.label}
                onOpen={() => {
                  markNotificationRead(item.id);
                  const target = resolveMockNotificationTarget(item);
                  if (target) router.push(target.href);
                  else setSelectedNoticeId(item.id);
                }}
                actions={item.category === "comments" ? (
                  replyingNoticeId === item.id ? (
                    <div className="grid w-full gap-2 rounded-[16px] bg-secondary/45 p-3">
                      <Input
                        value={replyDraft}
                        autoFocus
                        aria-label={`回复 ${item.actorName}`}
                        placeholder={`回复 @${item.actorName}`}
                        className="h-11 rounded-full bg-card"
                        onChange={(event) => setReplyDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            submitNoticeReply(item);
                          }
                        }}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="min-h-11 rounded-full"
                          onClick={() => {
                            setReplyingNoticeId(null);
                            setReplyDraft("");
                          }}
                        >
                          取消
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="min-h-11 rounded-full"
                          onClick={() => submitNoticeReply(item)}
                        >
                          发送回复
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-11 rounded-full"
                        onClick={() => {
                          setReplyingNoticeId(item.id);
                          setReplyDraft("");
                        }}
                      >
                        <Reply className="size-4" />
                        快速回复
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`更多评论操作：${item.actorName}`}
                        className="relative z-20 size-11 shrink-0 rounded-full"
                        onClick={() => setNoticeMenuId(item.id)}
                      >
                        <MoreHorizontal className="size-5" />
                      </Button>
                    </>
                  )
                ) : null}
              />
            ))
          ) : (
            <div className="p-5 text-sm text-muted-foreground">没有匹配的通知。</div>
          )}
        </div>
      </div>
    </section>
  ), [query, filteredAllNotices, unreadSummary.totalUnread, replyingNoticeId, replyDraft, markAllMessagesRead, markNotificationRead, setNotice, router, submitNoticeReply]);

  const chatContent = useMemo(() => (
    <section className="grid gap-4">
      <MessageCenterSearch
        value={query}
        label="搜索会话"
        placeholder="搜索消息、同学或圈子"
        onChange={setQuery}
      />
      <div className="grid gap-0 rounded-[24px] bg-card shadow-[var(--card-shadow)]">
        {filteredConversations.length > 0 ? (
          filteredConversations.map((conversation, index) => {
            const conversationDisplay = displayConversationName(conversation);
            const circleRole = conversationCircleRole(conversation);
            const conversationCircle =
              conversation.tab === "group" &&
              !conversation.targetId.startsWith("buddy-")
                ? getCircleFromStore(state, conversation.targetId)
                : undefined;
            const conversationView = createConversationViewModel({
              id: conversation.id,
              type: conversation.tab,
              targetId: conversation.targetId,
              title: conversationDisplay.displayName,
              secondaryTitle: conversationDisplay.secondaryName,
              initials: conversation.initials,
              latestMessage: conversation.lastMessage,
              latestAt: conversation.lastTime || conversation.status,
              unread: conversation.unread,
              pinned: conversation.pinned,
              muted: conversation.muted,
              sourceLabel: conversation.tab === "dm" ? "私聊" : conversation.targetId.startsWith("buddy-") ? "搭子小队" : "群聊",
            });

            return (
              <ConversationRow
                key={conversation.id}
                conversation={conversationView}
                divided={index > 0}
                onOpen={() => openConversation(conversation)}
                onMore={() => setConversationMenuId(conversation.id)}
                identityMark={conversation.tab === "dm" ? <IdentityMark identity={identityForUser(conversation.targetId)} compact /> : null}
                avatar={conversation.tab === "dm" ? (
                  <ProfileAvatarLink
                    profileId={conversation.targetId}
                    initials={conversation.initials}
                    name={conversationDisplay.displayName}
                    className="size-11 bg-secondary text-sm"
                  />
                ) : conversationCircle ? (
                  <Link
                    href={groupSourceHref(conversation.targetId)}
                    aria-label={`查看圈子：${conversation.name}`}
                    className="tap-feedback shrink-0 rounded-[14px]"
                  >
                    <CircleAvatar
                      name={conversationCircle.name}
                      avatarMediaId={conversationCircle.avatarMediaId}
                      avatarUrl={conversationCircle.avatarUrl}
                      className="size-11 rounded-[13px]"
                    />
                  </Link>
                ) : (
                  <Link
                    href={groupSourceHref(conversation.targetId)}
                    aria-label={`查看群聊来源：${conversation.name}`}
                    className="tap-feedback shrink-0 rounded-[14px]"
                  >
                    <span className="flex size-11 items-center justify-center rounded-[13px] bg-primary text-sm font-bold text-primary-foreground">
                      {conversation.initials}
                    </span>
                  </Link>
                )}
                badges={circleRole ? (
                  <Badge variant="outline" className="shrink-0 rounded-full px-2 py-0.5 text-[10px]">
                    {circleRole}
                  </Badge>
                ) : undefined}
              />
            );
          })
        ) : (
          <div className="p-5 text-sm text-muted-foreground">没有匹配的消息。</div>
        )}
      </div>
    </section>
  ), [query, filteredConversations, state, displayConversationName, conversationCircleRole, openConversation, identityForUser]);

  const messageNavigation = (
    <MessageCenterNavigation
      section={messageSection}
      chatFilter={activeTab === "dm" || activeTab === "group" || activeTab === "archived" ? activeTab : "all"}
      notificationFilter={notificationFilter}
      counts={navigationCounts}
      onSectionChange={selectMessageSection}
      onChatFilterChange={(filter) => {
        setActiveNoticeType(null);
        if (selectedId) closeConversation();
        setActiveTab(filter);
      }}
      onNotificationFilterChange={selectNotificationFilter}
    />
  );

  const noticeMenuSheet = noticeMenuItem ? (
    <MockSheet
      open={Boolean(noticeMenuItem)}
      title="评论操作"
      description="举报针对这条评论；屏蔽后将不再看到对方的内容和私信。"
      onClose={() => setNoticeMenuId(null)}
    >
      {noticeMenuItem ? (
        <div className="grid gap-2 pb-8">
          <Button
            type="button"
            variant="ghost"
            className="h-12 justify-start rounded-[16px] text-destructive"
            onClick={() => {
              setReportContext({
                recordTargetType: "comment",
                target: {
                  type: "comment",
                  id: noticeMenuItem.commentId ?? noticeMenuItem.id,
                  title: `${noticeMenuItem.actorName} 的评论`,
                  summary:
                    noticeMenuItem.commentText ??
                    noticeMenuItem.postTitle ??
                    "评论",
                },
                notificationId: noticeMenuItem.id,
              });
              setNoticeMenuId(null);
            }}
          >
            <Flag className="size-4" />
            举报评论
          </Button>
          {noticeMenuItem.actorId ? (
            <Button
              type="button"
              variant="ghost"
              className="h-12 justify-start rounded-[16px] text-destructive"
              onClick={() => {
                setNoticeMenuId(null);
                setPendingBlockUser({
                  id: noticeMenuItem.actorId!,
                  name: noticeMenuItem.actorName,
                });
              }}
            >
              <CircleSlash className="size-4" />
              屏蔽用户
            </Button>
          ) : null}
        </div>
      ) : null}
    </MockSheet>
  ) : null;

  const reportFlowOverlay = reportContext ? (
    <ReportFlow
      open={Boolean(reportContext)}
      target={reportContext?.target ?? null}
      onClose={() => setReportContext(null)}
      onSubmit={(input) => {
        if (!reportContext) throw new Error("举报对象不存在。");
        const record = addReportRecord({
          targetType: reportContext.recordTargetType,
          targetId: reportContext.target.id,
          targetTitle: reportContext.target.title,
          reason: input.reason,
          detail: input.detail,
        });
        if (reportContext.notificationId) {
          markNotificationRead(reportContext.notificationId);
        }
        setNotice("举报已记录到安全与反馈；屏蔽仍是独立操作。");
        return { id: record.id };
      }}
    />
  ) : null;

  const blockConfirmDialog = pendingBlockUser ? (
    <MockDialog
      open={Boolean(pendingBlockUser)}
      variant="confirm"
      title={`屏蔽 ${pendingBlockUser?.name ?? "该用户"}？`}
      description="屏蔽后将不再展示对方内容，也不能继续私信；可在设置中解除。"
      onClose={() => setPendingBlockUser(null)}
      actions={(
        <>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setPendingBlockUser(null)}
          >
            取消
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => {
              if (!pendingBlockUser) return;
              blockUser(pendingBlockUser.id);
              setPendingBlockUser(null);
              setNotice("已屏蔽该用户，可在设置页解除。");
            }}
          >
            确认屏蔽
          </Button>
        </>
      )}
    />
  ) : null;

  const conversationMenuSheet = menuConversation ? (
    <MockSheet
      open={Boolean(menuConversation)}
      title={menuConversation ? `${displayConversationName(menuConversation).displayName} 设置` : "会话设置"}
        description="管理置顶、提醒、共享内容和会话记录。"
      surface="solid"
      onClose={() => setConversationMenuId(null)}
    >
      {menuConversation ? (
        <div className="grid gap-5 pb-8">
          {menuConversation.tab === "dm" ? (
            <section className="grid gap-2">
              <p className="px-1 text-xs font-semibold text-muted-foreground">用户关系</p>
              <Button asChild variant="ghost" className="h-12 justify-start rounded-[16px]">
                <Link href={`/profile/${menuConversation.targetId}`}>查看主页</Link>
              </Button>
              <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px]" onClick={() => openRemarkSheet(menuConversation.targetId, menuConversation.name)}>
                <UserPlus className="size-4" />
                设置备注名
              </Button>
            </section>
          ) : null}

          <section className="grid gap-2">
            <p className="px-1 text-xs font-semibold text-muted-foreground">会话内容</p>
            <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px] bg-secondary/35" onClick={() => {
              setMessageSearchConversationId(menuConversation.id);
              setMessageSearchQuery("");
              setConversationMenuId(null);
            }}>
              <Search className="size-4" />
              搜索聊天记录
            </Button>
            <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px] bg-secondary/35" onClick={() => {
              setSharedMediaConversationId(menuConversation.id);
              setConversationMenuId(null);
            }}>
              <Images className="size-4" />
              共享图片
              <span className="ml-auto text-xs text-muted-foreground">{menuConversation.messages.reduce((total, message) => total + (message.mediaAssetIds?.length ?? 0), 0)}</span>
            </Button>
          </section>

          <section className="grid gap-2">
            <p className="px-1 text-xs font-semibold text-muted-foreground">聊天设置</p>
            <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px]" onClick={() => {
              setConversationUnread(menuConversation.id, menuConversation.unread > 0 ? 0 : 1);
              setNotice(menuConversation.unread > 0 ? "已标为已读。" : "已标为未读。");
              setConversationMenuId(null);
            }}>
              <Check className="size-4" />
              {menuConversation.unread > 0 ? "标为已读" : "标为未读"}
            </Button>
            <button type="button" aria-pressed={Boolean(menuConversation.pinned)} className="tap-feedback flex min-h-12 items-center gap-3 rounded-[16px] bg-secondary/35 px-4 text-left text-sm font-semibold" onClick={() => {
              toggleConversationPinned(menuConversation.id);
              setNotice(menuConversation.pinned ? "已取消置顶。" : "已置顶聊天。");
            }}>
              {menuConversation.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
              置顶聊天
              <span className={cn("ml-auto h-6 w-11 rounded-full p-0.5 transition", menuConversation.pinned ? "bg-primary" : "bg-muted")}><span className={cn("block size-5 rounded-full bg-white shadow-sm transition", menuConversation.pinned && "translate-x-5")} /></span>
            </button>
            <button type="button" aria-pressed={Boolean(menuConversation.muted)} className="tap-feedback flex min-h-12 items-center gap-3 rounded-[16px] bg-secondary/35 px-4 text-left text-sm font-semibold" onClick={() => {
              toggleConversationMuted(menuConversation.id);
              setNotice(menuConversation.muted ? "已取消消息免打扰。" : "已开启消息免打扰。");
            }}>
              {menuConversation.muted ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              消息免打扰
              <span className={cn("ml-auto h-6 w-11 rounded-full p-0.5 transition", menuConversation.muted ? "bg-primary" : "bg-muted")}><span className={cn("block size-5 rounded-full bg-white shadow-sm transition", menuConversation.muted && "translate-x-5")} /></span>
            </button>
          </section>

          <section className="grid gap-2 border-t border-border/70 pt-4">
            <p className="px-1 text-xs font-semibold text-muted-foreground">安全与记录</p>
            <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px]" onClick={() => {
              setConversationMenuId(null);
              setDialog({ title: "清空聊天记录", description: "只清空当前聊天记录，保留会话入口，不取消关注、不拉黑、不退出圈子。", action: "clear", conversationId: menuConversation.id });
            }}>
              <Trash2 className="size-4" />
              清空聊天记录
            </Button>
            <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px]" onClick={() => {
              setConversationMenuId(null);
              setReportContext({
                recordTargetType:
                  menuConversation.tab === "dm" ? "user" : "message",
                target: {
                  type: menuConversation.tab === "dm" ? "user" : "message",
                  id:
                    menuConversation.tab === "dm"
                      ? menuConversation.targetId
                      : menuConversation.id,
                  title: `${displayConversationName(menuConversation).displayName} 的会话`,
                  summary:
                    menuConversation.tab === "dm"
                      ? "来自私聊会话的用户举报"
                      : "来自群聊会话的消息举报",
                },
              });
            }}>
              <Flag className="size-4" />
              举报
            </Button>
            {menuConversation.tab === "dm" ? (
              <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px] text-destructive" onClick={() => {
                setConversationMenuId(null);
                setDialog({ title: "屏蔽用户", description: "屏蔽后会过滤对方内容和私信入口，可在设置页黑名单管理解除。", action: "block", conversationId: menuConversation.id });
              }}>
                <CircleSlash className="size-4" />
                屏蔽用户
              </Button>
            ) : (
              <p className="rounded-[16px] bg-secondary/45 p-3 text-xs leading-5 text-muted-foreground">群聊与圈子关系绑定。如需退出，请前往圈子详情。</p>
            )}
            <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px] text-destructive" onClick={() => {
              setConversationMenuId(null);
              setDialog({
                title: "删除会话",
                description: menuConversation.tab === "group" ? "只从消息列表隐藏这个群聊；你仍在圈子内，从圈子详情进入群聊会恢复。" : "只从消息列表隐藏这段私聊；不取消关注、不拉黑对方。",
                action: "delete",
                conversationId: menuConversation.id,
              });
            }}>
              <Trash2 className="size-4" />
              删除会话
            </Button>
          </section>
        </div>
      ) : null}
    </MockSheet>
  ) : null;

  const remarkSheet = remarkTargetId ? (
    <MockSheet
      open={Boolean(remarkTargetId)}
      title={remarkDisplay?.hasRemark ? "修改备注名" : "设置备注名"}
      description="备注仅自己可见，用于搜索和辨认联系人。"
      surface="solid"
      onClose={() => {
        setRemarkTargetId(null);
        setRemarkDraft("");
      }}
    >
      <div className="grid gap-4 pb-10">
        <div className="rounded-[18px] bg-secondary/45 p-3">
          <p className="text-sm font-bold">{remarkDisplay?.displayName || remarkTargetName}</p>
          <p className="mt-1 text-xs text-muted-foreground">当前昵称：{remarkTargetName}</p>
        </div>
        <label className="grid gap-2">
          <span className="text-sm font-semibold">备注名</span>
          <Input
            value={remarkDraft}
            aria-label="备注名输入框"
            placeholder="给这位同学起一个好记的备注"
            className="h-12 rounded-[18px] bg-secondary/35"
            onChange={(event) => setRemarkDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                saveRemark();
              }
            }}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="secondary" className="h-11 rounded-full" onClick={clearRemark}>
            清除备注
          </Button>
          <Button type="button" className="h-11 rounded-full" onClick={saveRemark}>
            保存备注
          </Button>
        </div>
      </div>
    </MockSheet>
  ) : null;

  const messageSearchSheet = messageSearchConversation ? (
    <MockSheet
      open={Boolean(messageSearchConversation)}
      title="搜索聊天记录"
      description={messageSearchConversation ? displayConversationName(messageSearchConversation).displayName : undefined}
      surface="solid"
      onClose={() => {
        setMessageSearchConversationId(null);
        setMessageSearchQuery("");
      }}
    >
      <div className="grid gap-3 pb-8">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={messageSearchQuery} placeholder="搜索消息文字" className="h-12 rounded-full bg-secondary/40 pl-11" onChange={(event) => setMessageSearchQuery(event.target.value)} />
        </label>
        {messageSearchQuery.trim() ? (
          messageSearchResults.length ? messageSearchResults.map((message) => (
            <article key={message.id} className="rounded-[16px] bg-secondary/35 p-3">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>{message.from === "me" || message.senderId === state.profile.id ? "我" : messageSearchConversation?.name}</span><time>{formatRelativeTime(message.createdAtIso, message.time)}</time></div>
              <p className="mt-1 text-sm leading-6">{message.taskCard ? `${message.taskCard.status} · ${message.taskCard.title}` : message.text || "[图片]"}</p>
            </article>
          )) : <p className="rounded-[16px] bg-secondary/35 p-4 text-sm text-muted-foreground">没有找到匹配的聊天记录。</p>
        ) : <p className="px-1 text-sm text-muted-foreground">输入关键词查找这段会话里的文字。</p>}
      </div>
    </MockSheet>
  ) : null;

  const sharedMediaSheet = sharedMediaConversation ? (
    <MockSheet open={Boolean(sharedMediaConversation)} title="共享图片" description={sharedMediaConversation ? displayConversationName(sharedMediaConversation).displayName : undefined} surface="solid" onClose={() => setSharedMediaConversationId(null)}>
      <div className="pb-8">{sharedMediaIds.length ? <MediaGallery assetIds={sharedMediaIds} /> : <p className="rounded-[16px] bg-secondary/35 p-4 text-sm text-muted-foreground">这段会话还没有共享图片。</p>}</div>
    </MockSheet>
  ) : null;

  if (activeConversation) {
    const activeConversationName = displayConversationName(activeConversation);
    const activeCircleRole = conversationCircleRole(activeConversation);
    const activeCircle =
      activeConversation.tab === "group" &&
      !activeConversation.targetId.startsWith("buddy-")
        ? getCircleFromStore(state, activeConversation.targetId)
        : undefined;
    const activeTaskCard = [...activeConversation.messages]
      .reverse()
      .find((message) => message.taskCard)?.taskCard;

    return (
      <MobileShell mainClassName="space-y-4">
        <section className="theme-card flex min-h-[calc(100vh-160px)] flex-col overflow-hidden rounded-[26px]">
          <div className="flex min-w-0 items-center justify-between gap-3 border-b border-border/70 bg-card p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="返回会话列表"
                className="shrink-0 rounded-full"
                onClick={closeConversation}
              >
                <ArrowLeft className="size-5" />
              </Button>
              {activeConversation.tab === "dm" ? (
                <ProfileAvatarLink
                  profileId={activeConversation.targetId}
                  initials={activeConversation.initials}
                  name={activeConversationName.displayName}
                  className="size-11 bg-secondary text-sm"
                />
              ) : (
                <Link
                  href={groupSourceHref(activeConversation.targetId)}
                  aria-label={`查看圈子：${activeConversation.name}`}
                  className="tap-feedback relative z-20 shrink-0 rounded-[13px] shadow-sm"
                >
                  {activeCircle ? (
                    <CircleAvatar
                      name={activeCircle.name}
                      avatarMediaId={activeCircle.avatarMediaId}
                      avatarUrl={activeCircle.avatarUrl}
                      className="size-11 rounded-[13px]"
                    />
                  ) : (
                    <span className="flex size-11 items-center justify-center rounded-[13px] bg-primary text-sm font-semibold text-primary-foreground">
                      {activeConversation.initials}
                    </span>
                  )}
                </Link>
              )}
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5"><h1 className="truncate text-base font-bold">{activeConversationName.displayName}</h1>{activeConversation.tab === "dm" ? <IdentityMark identity={identityForUser(activeConversation.targetId)} compact /> : null}</div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {activeConversation.blocked ? "已拉黑 · " : ""}
                  {activeConversationName.secondaryName ? `${activeConversationName.secondaryName} · ` : ""}
                  {activeCircleRole ? `${activeCircleRole} · ` : ""}{activeConversation.meta} · {activeConversation.status}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="更多聊天设置"
              className="shrink-0 rounded-full"
              onClick={() => setConversationMenuId(activeConversation.id)}
            >
              <MoreHorizontal className="size-5" />
            </Button>
          </div>

          {activeTaskCard ? (
            <CollaborationContextCard
              summary={mockCollaborationSummary(activeTaskCard)}
            />
          ) : null}

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-secondary/20 p-4">
            {activeConversation.messages.length > 0 ? (
              <>
                <div className="mx-auto w-fit rounded-full bg-card/85 px-3 py-1 text-xs font-semibold text-muted-foreground shadow-sm">
                  今天
                </div>
                {activeConversation.messages.map((message) => {
                  const mine = message.senderId ? message.senderId === state.profile.id : message.from === "me";
                  const repliedMessage = message.replyToMessageId ? activeConversation.messages.find((item) => item.id === message.replyToMessageId) : undefined;
                  const sender = allUsers.find((user) => user.id === message.senderId);
                  const senderName = mine
                    ? "我"
                    : sender?.profile?.nickname || sender?.name || activeConversationName.displayName;
                  const senderInitials = mine
                    ? currentUserInitial
                    : sender?.profile?.initials || sender?.name?.slice(0, 1) || activeConversation.initials;
                  const avatar = mine ? (
                    <ProfileAvatarLink
                      profileId={state.profile.id}
                      initials={senderInitials}
                      name="我"
                      className="size-8 bg-primary/12 text-[11px] text-primary shadow-sm"
                    />
                  ) : (
                    <ProfileAvatarLink
                      profileId={message.senderId || activeConversation.targetId}
                      initials={senderInitials}
                      name={senderName}
                      className="size-8 bg-card text-[11px] shadow-sm"
                    />
                  );
                  if (message.taskCard) {
                    return (
                      <CollaborationStatusMessage
                        key={message.id}
                        task={message.taskCard}
                        timeLabel={formatRelativeTime(message.createdAtIso, message.time)}
                      />
                    );
                  }
                  if (message.contentCard) {
                    return (
                      <ContentCardMessage
                        key={message.id}
                        card={message.contentCard}
                        mine={mine}
                        timeLabel={formatRelativeTime(message.createdAtIso, message.time)}
                      />
                    );
                  }
                  return (
                    <MessageBubble
                      key={message.id}
                      messageId={message.id}
                      mine={mine}
                      group={activeConversation.tab === "group"}
                      senderName={senderName}
                      avatar={avatar}
                      identityMark={activeConversation.tab === "group" && !mine ? <IdentityMark identity={identityForUser(sender?.id)} compact /> : null}
                      body={message.text}
                      quote={repliedMessage ? <p className={cn("mb-2 line-clamp-2 rounded-[10px] border-l-2 px-2 py-1 text-xs opacity-75", mine ? "border-primary-foreground/60 bg-white/10" : "border-primary bg-secondary/60")}>{repliedMessage.text || "[图片]"}</p> : null}
                      media={message.mediaAssetIds?.length ? <MediaGallery assetIds={message.mediaAssetIds} className="mt-2 max-w-[280px]" /> : null}
                      timeLabel={formatRelativeTime(message.createdAtIso, message.time)}
                      deliveryStatus="sent"
                      onOpenActions={activeConversation.tab === "group" ? () => setMessageMenuId(message.id) : undefined}
                    />
                  );})}
              </>
            ) : (
              <div className="rounded-[20px] bg-card p-4 text-center text-sm leading-6 text-muted-foreground">
              当前会话还没有消息，可以发送第一条消息。
              </div>
            )}
          </div>

          <div className="border-t border-border/70 bg-card p-3">
            {activeConversation.closedAt ? (
              <p className="mb-2 rounded-[12px] bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200">
                圈子已关闭，此群聊仅保留历史消息，不能继续发送。
              </p>
            ) : null}
            {activeConversation.tab === "group" && replyToMessageId ? (
              <div className="mb-2 flex min-h-10 items-center gap-2 rounded-[12px] bg-secondary/55 px-3 text-xs">
                <Reply className="size-3.5 text-primary" /><span className="min-w-0 flex-1 truncate">正在回复：{activeConversation.messages.find((item) => item.id === replyToMessageId)?.text || "图片消息"}</span>
                <button type="button" aria-label="取消引用回复" className="flex size-8 items-center justify-center rounded-[8px]" onClick={() => setReplyToMessageId(undefined)}><X className="size-4" /></button>
              </div>
            ) : null}
            <div className="flex min-w-0 items-center gap-2">
              <Button type="button" variant="ghost" size="icon" aria-label="选择表情" className="shrink-0 rounded-full" onClick={() => setShowEmoji((value) => !value)}><SmilePlus className="size-4" /></Button>
              {activeConversation.tab === "group" ? <Button type="button" variant="ghost" size="icon" aria-label="@群成员" className="shrink-0 rounded-full" onClick={() => setDraft((value) => `${value}${value && !value.endsWith(" ") ? " " : ""}@`)}><AtSign className="size-4" /></Button> : null}
              <Input
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setNotice("");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitMessage();
                  }
                }}
              disabled={Boolean(activeConversation.closedAt)}
              placeholder={activeConversation.closedAt ? "圈子已关闭" : activeConversation.blocked ? "已拉黑，无法继续发送" : "输入消息"}
                className="h-11 rounded-full bg-secondary/45"
              />
              <Button type="button" size="icon" aria-label="发送" className="shrink-0 rounded-full" disabled={Boolean(activeConversation.closedAt)} onClick={submitMessage}>
                <Send className="size-4" />
              </Button>
            </div>
            {showEmoji ? (
              <div className="mt-2 grid grid-cols-8 gap-1 rounded-[14px] bg-secondary/35 p-2">
                {["😀", "😂", "🥹", "😍", "👍", "👏", "🎉", "❤️", "🤝", "📚", "☕", "🏃", "😴", "😭", "🤔", "✨"].map((emoji) => (
                  <button key={emoji} type="button" className="tap-feedback flex aspect-square items-center justify-center rounded-[9px] text-xl hover:bg-card" onClick={() => setDraft((current) => `${current}${emoji}`)}>{emoji}</button>
                ))}
              </div>
            ) : null}
            <div className="mt-2">
              <MediaUploader value={messageAssets} onChange={setMessageAssets} ownerId={state.profile.id} purpose="message" maxFiles={9} label="添加聊天图片" />
            </div>
            <div className="mt-2 min-w-0">
              <p className="truncate text-xs text-muted-foreground">
          {notice || "请勿在聊天中发送学号、证件号码等敏感信息。"}
              </p>
            </div>
          </div>
        </section>

        {conversationMenuSheet}
        {remarkSheet}
        {messageSearchSheet}
        {sharedMediaSheet}
        {reportFlowOverlay}
        {blockConfirmDialog}
        <MockSheet
          open={Boolean(messageMenuId)}
          title="消息操作"
          description="选择要对这条消息执行的操作"
          surface="solid"
          onClose={() => setMessageMenuId(null)}
        >
          <div className="grid gap-2 pb-6">
            <Button
              type="button"
              variant="ghost"
              className="h-12 justify-start rounded-[16px] bg-secondary/35"
              onClick={() => {
                if (messageMenuId) setReplyToMessageId(messageMenuId);
                setMessageMenuId(null);
              }}
            >
              <Reply className="size-4" />
              引用回复
            </Button>
          </div>
        </MockSheet>

        <MockDialog
          open={Boolean(dialog)}
          title={dialog?.title ?? ""}
          description={dialog?.description}
          variant={dialog?.action ? "confirm" : "notice"}
          onClose={() => setDialog(null)}
          actions={dialog?.action ? (
            <>
              <Button type="button" variant="ghost" size="sm" onClick={() => setDialog(null)}>取消</Button>
              <Button type="button" variant="destructive" size="sm" onClick={runDialogAction}>确认</Button>
            </>
          ) : undefined}
        />
      </MobileShell>
    );
  }

  if (activeNoticeType) {
    const filteredNoticeItems = activeNoticeItems.filter((item) => {
      const keyword = query.trim().toLowerCase();
      if (!keyword) return true;
      return [item.actorName, item.action, item.postTitle, item.commentText, item.time]
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });

    return (
      <MobileShell mainClassName="space-y-4 pt-1">
        {messageNavigation}

        <label className="relative block">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            aria-label="搜索通知"
            placeholder="搜索通知、同学或帖子"
            className="h-12 rounded-full border-border/70 bg-secondary/40 pl-11 text-[15px]"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <section className="theme-card flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[20px] p-3">
          <div className="min-w-0">
            <p className="text-sm font-bold">
              {unreadNoticeCount(activeNoticeType)} 条未读
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">已读通知仍保留，方便之后回来查看。</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="rounded-full"
              disabled={unreadNoticeCount(activeNoticeType) === 0}
              onClick={() => {
                markAllNotificationsRead(activeNoticeType);
                setNotice("这类通知已全部标为已读。");
              }}
            >
              <CheckCheck className="size-4" />
              全部标为已读
            </Button>
          </div>
        </section>

        <section className="grid gap-3">
          {filteredNoticeItems.length > 0 ? (
            filteredNoticeItems.map((item) => {
              const isFollowing = Boolean(item.actorId && state.followingIds.includes(item.actorId));
              const actorDisplay = displayNoticeActor(item);
              const target = resolveMockNotificationTarget(item);
              return (
                <article
                  key={item.id}
                  className={cn("theme-card grid gap-3 rounded-[22px] p-4", !item.read && "ring-1 ring-primary/18", target && "tap-feedback cursor-pointer")}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest("a,button,input")) return;
                    markNotificationRead(item.id);
                    if (target) router.push(target.href);
                  }}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {item.actorId ? (
                      <ProfileAvatarLink
                        profileId={item.actorId}
                        initials={item.actorInitials}
                        name={actorDisplay.displayName}
                        className="size-12 bg-secondary text-sm text-primary"
                      />
                    ) : (
                      <NoticeThumb type={item.category} />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex min-w-0 items-center gap-2">
                            <h2 data-notification-actor="true" className="truncate text-[13px] font-medium text-foreground/65">{actorDisplay.displayName}</h2>
                            {item.actorId ? <IdentityMark identity={identityForUser(item.actorId)} compact /> : null}
                            {!item.read ? <Badge className="shrink-0 rounded-full px-2 py-0.5 text-[10px]">未读</Badge> : null}
                          </div>
                          {actorDisplay.secondaryName ? (
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">{actorDisplay.secondaryName}</p>
                          ) : null}
                          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{item.action}</p>
                        </div>
                        <span className="shrink-0 text-[10px] text-muted-foreground/70 tabular-nums">{item.time}</span>
                      </div>
                      {item.commentText ? (
                        <p data-notification-content="true" className="mt-2 rounded-[16px] bg-secondary/35 p-3 text-[15px] leading-6 text-foreground">
                          {item.commentText}
                        </p>
                      ) : null}
                      {item.replyText ? (
                        <p className="mt-2 rounded-[16px] bg-primary/10 p-3 text-sm leading-6 text-primary">
                          已回复：{item.replyText}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {item.postTitle && item.postId ? (
                    <Link href={getPostIdDetailHref(item.postId)} className="tap-feedback rounded-[16px] bg-secondary/35 p-3 text-sm font-semibold leading-6" onClick={() => markNotificationRead(item.id)}>
                      查看内容 · {item.postTitle}
                    </Link>
                  ) : null}

                  {replyingNoticeId === item.id ? (
                    <div className="grid gap-2 rounded-[18px] bg-secondary/35 p-3" onClick={(event) => event.stopPropagation()}>
                      <Input
                        value={replyDraft}
                        autoFocus
                        aria-label={`回复 ${actorDisplay.displayName}`}
                        placeholder={`回复 @${actorDisplay.displayName}`}
                        className="h-11 rounded-full bg-card"
                        onChange={(event) => {
                          setReplyDraft(event.target.value);
                          setNotice("");
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            submitNoticeReply(item);
                          }
                        }}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="rounded-full"
                          onClick={() => {
                            setReplyingNoticeId(null);
                            setReplyDraft("");
                          }}
                        >
                          取消
                        </Button>
                        <Button type="button" size="sm" className="rounded-full" onClick={() => submitNoticeReply(item)}>
                          发送回复
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex min-w-0 items-center justify-between gap-2" onClick={(event) => event.stopPropagation()}>
                    {activeNoticeType === "follows" && item.actorId ? (
                      isFollowing ? (
                        <Button asChild size="sm" className="rounded-full">
                          <Link href={`/profile/${item.actorId}`} onClick={() => markNotificationRead(item.id)}>查看主页</Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          className="rounded-full"
                          onClick={() => {
                            toggleFollow(item.actorId!);
                            markNotificationRead(item.id);
                            setNotice("已回关。");
                          }}
                        >
                          回关
                        </Button>
                      )
                    ) : activeNoticeType === "likes" && item.postId ? (
                      <Button asChild size="sm" className="rounded-full">
                        <Link href={getPostIdDetailHref(item.postId)} onClick={() => markNotificationRead(item.id)}>查看原帖</Link>
                      </Button>
                    ) : activeNoticeType === "comments" ? (
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full"
                        onClick={() => {
                          setReplyingNoticeId(item.id);
                          setReplyDraft("");
                        }}
                      >
                        <Reply className="size-4" />
                        快速回复
                      </Button>
                    ) : target ? <Button asChild size="sm" className="rounded-full"><Link href={target.href} onClick={() => markNotificationRead(item.id)}>{target.label}</Link></Button> : null}
                    {activeNoticeType === "comments" ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`更多评论操作：${actorDisplay.displayName}`}
                        className="shrink-0 rounded-full text-muted-foreground"
                        onClick={() => setNoticeMenuId(item.id)}
                      >
                        <MoreHorizontal className="size-5" />
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            })
          ) : (
            <div className="theme-card rounded-[22px] p-6 text-center text-sm text-muted-foreground">
              暂时没有这类通知。
            </div>
          )}
        </section>

        {notice ? <p className="rounded-[18px] bg-primary/10 p-3 text-sm font-semibold text-primary">{notice}</p> : null}

        {noticeMenuSheet}
        {remarkSheet}
        {reportFlowOverlay}
        {blockConfirmDialog}
      </MobileShell>
    );
  }

  return (
    <MessageCenterView
      navigation={messageNavigation}
      feedback={
        notice ? (
          <p className="rounded-[18px] bg-primary/10 p-3 text-sm font-semibold text-primary">
            {notice}
          </p>
        ) : null
      }
      overlays={
        <>
          {conversationMenuSheet}
          {noticeMenuSheet}
          {remarkSheet}
          {messageSearchSheet}
          {sharedMediaSheet}
          {reportFlowOverlay}
          {blockConfirmDialog}

          <MockSheet
            open={Boolean(selectedNotice)}
            title={selectedNotice?.action ?? "通知详情"}
            description={
              selectedNotice
                ? `${mockNotificationCategoryLabel(selectedNotice.category)} · ${selectedNotice.actorName} · ${selectedNotice.time}`
                : undefined
            }
            surface="solid"
            onClose={() => setSelectedNoticeId(null)}
          >
            {selectedNotice ? (
              <div className="grid gap-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
                <div className="rounded-[18px] bg-secondary/45 p-4">
                  <p className="text-[15px] leading-7 text-foreground">
                    {selectedNotice.commentText ||
                      selectedNotice.postTitle ||
                      selectedNotice.action}
                  </p>
                  {selectedNotice.replyText ? (
                    <p className="mt-3 rounded-[14px] bg-primary/10 p-3 text-sm leading-6 text-primary">
                      已回复：{selectedNotice.replyText}
                    </p>
                  ) : null}
                </div>
                {selectedNoticeTarget ? (
                  <Button
                    type="button"
                    className="min-h-11 rounded-full"
                    onClick={() => {
                      const href = selectedNoticeTarget.href;
                      setSelectedNoticeId(null);
                      router.push(href);
                    }}
                  >
                    {selectedNoticeTarget.label}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </MockSheet>

          <MockDialog
            open={Boolean(dialog)}
            title={dialog?.title ?? ""}
            description={dialog?.description}
            variant={dialog?.action ? "confirm" : "notice"}
            onClose={() => setDialog(null)}
            actions={
              dialog?.action ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDialog(null)}
                  >
                    取消
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={runDialogAction}
                  >
                    确认
                  </Button>
                </>
              ) : undefined
            }
          />
        </>
      }
    >
      <MessageSectionPanel
        section="contacts"
        activeSection={messageSection}
        visited={visitedSections.contacts}
      >
        {contactsContent}
      </MessageSectionPanel>

      <MessageSectionPanel
        section="notifications"
        activeSection={messageSection}
        visited={visitedSections.notifications}
      >
        {notificationsContent}
      </MessageSectionPanel>

      <MessageSectionPanel
        section="chat"
        activeSection={messageSection}
        visited={visitedSections.chat}
      >
        {chatContent}
      </MessageSectionPanel>
    </MessageCenterView>
  );
}
