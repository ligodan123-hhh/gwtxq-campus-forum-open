"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  AtSign,
  Ban,
  Bell,
  CheckCheck,
  Copy,
  Heart,
  Images,
  ImagePlus,
  LoaderCircle,
  MessageCircle,
  MoreHorizontal,
  Pin,
  Flag,
  Reply,
  Search,
  Send,
  Smile,
  SmilePlus,
  Trash2,
  Undo2,
  Users,
  VolumeX,
  X,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import {
  RemoteMediaGallery,
  type RemoteMedia,
} from "@/components/remote-media-gallery";
import { ContactDirectory } from "@/components/contact-directory";
import { IdentityMark } from "@/components/identity-mark";
import { ConversationRow } from "@/components/conversation-row";
import { CollaborationContextCard } from "@/components/collaboration-context-card";
import { CollaborationStatusMessage } from "@/components/collaboration-status-message";
import { ContentCardMessage } from "@/components/content-card-message";
import { MessageBubble } from "@/components/message-bubble";
import { MessageNotificationItem } from "@/components/message-notification-item";
import { RelationshipButton } from "@/components/relationship-button";
import {
  MessageCenterNavigation,
  type MessageCenterSection,
  type MessageChatFilter,
  type MessageNotificationFilter,
} from "@/components/message-center-navigation";
import { MessageCenterView } from "@/components/message-center-view";
import { MessageSectionPanel } from "@/components/message-section-panel";
import { usePlatformRuntime } from "@/components/platform-runtime-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { RemoteAvatar } from "@/components/remote-avatar";
import {
  ReportFlow,
  type ReportFlowTarget,
} from "@/components/report-flow";
import { mergeLatestMessagePage, nextChatPollDelay } from "@/lib/message-polling";
import {
  EMOJI_GROUPS,
  RECENT_EMOJI_KEY,
  STICKER_BODY,
  STICKER_FAVORITES_KEY,
  isBigEmoji,
  isStickerMessage,
  pushRecent,
  type StickerFavorite,
} from "@/lib/chat-emoji";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useUnreadSummary } from "@/hooks/use-unread-summary";
import { broadcastCommunitySync } from "@/lib/community/sync-events";
import {
  createConversationViewModel,
  normalizeNotificationFilter,
  type UnreadSummary,
  type MessageContentCardViewModel,
  type MessageKind,
  type MessageTaskCardViewModel,
} from "@/lib/message-center";
import type {
  NetworkContactPreference,
  NetworkContactViewModel,
} from "@/lib/network";
import { compressImageForUpload, uploadServerImage } from "@/lib/server-media-client";
import { formatRelativeTime } from "@/lib/utils";
import { useChatScroll } from "@/hooks/use-chat-scroll";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import {
  createWorkflowTaskViewModel,
  type WorkflowActionPresentation,
  type WorkflowApiItem,
} from "@/lib/workflow-view-model";
import type { IdentityMarkViewModel } from "@/lib/identity-recognition";
import type { SocialNotificationPresentation } from "@/lib/notification-presentation";
import { useMeaningfulUi } from "@/hooks/use-meaningful-ui";
import { useMessageCenterSection } from "@/hooks/use-message-center-section";
import { CircleAvatar } from "@/components/circle-avatar";

type Conversation = {
  id: string;
  type: "dm" | "group";
  title: string;
  initials: string;
  avatarMediaId: string | null;
  avatarUrl: string | null;
  peerId: string | null;
  accountConversation: boolean;
  actingAccountId: string | null;
  peerAccountId: string | null;
  peerAccountKind: "person" | "entity" | null;
  latestMessage: {
    id: string;
    kind: MessageKind;
    body: string;
    metadata: Record<string, unknown>;
    senderId: string;
    createdAt: string;
  } | null;
  unread: number;
  pinned: boolean;
  muted: boolean;
  activeWorkflowId: string | null;
  requestStatus: "accepted" | "pending" | "rejected";
  requestDirection: "none" | "incoming" | "outgoing";
  campusAccessStatus: "unverified" | "pending" | "needs_changes" | "approved" | "rejected" | "revoked";
  identityMark: IdentityMarkViewModel | null;
  closedAt: string | null;
};
type Message = {
  id: string;
  kind: MessageKind;
  body: string;
  metadata: Record<string, unknown>;
  senderId: string;
  replyToMessageId: string | null;
  createdAt: string;
  sender: {
    id: string;
    accountId: string | null;
    nickname: string;
    initials: string;
    avatarMediaId: string | null;
    avatarUrl: string | null;
    profileHref: string | null;
    campusAccessStatus: "unverified" | "pending" | "needs_changes" | "approved" | "rejected" | "revoked";
    identityMark: IdentityMarkViewModel | null;
  };
  media: RemoteMedia[];
  mentionUserIds?: string[];
  recalledAt?: string | null;
  reactions?: Array<{ emoji: string; count: number; reacted: boolean }>;
  pending?: boolean;
  failed?: boolean;
};
type PendingMessage = Message & {
  idempotencyKey: string;
  attachments: ComposerAttachment[];
  pendingMentionIds: string[];
};
class MessageAttachmentUploadError extends Error {
  constructor(
    message: string,
    readonly optimisticId: string,
  ) {
    super(message);
    this.name = "MessageAttachmentUploadError";
  }
}
type ComposerAttachment = {
  id: string;
  file: File;
  localUrl: string;
  status: "ready" | "uploading" | "failed";
  error: string | null;
};

function readStoredJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 隐私模式等写入失败时仅影响本次会话的收藏/最近表情
  }
}
type MessagePage = {
  items: Message[];
  olderCursor: string | null;
  peerReadMessageId?: string | null;
  peerTyping?: boolean;
};

/** 聊天里的时间分隔：今天只显示时刻，昨天加“昨天”，更早显示月日 */
function formatChatDivider(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const dayKey = (input: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(input);
  const time = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  const now = new Date();
  if (dayKey(date) === dayKey(now)) return time;
  if (dayKey(date) === dayKey(new Date(now.getTime() - 86_400_000))) return `昨天 ${time}`;
  const monthDay = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
  }).format(date);
  return `${monthDay} ${time}`;
}
type ConversationMember = {
  id: string;
  nickname: string;
  initials: string;
  avatarMediaId: string | null;
  avatarUrl: string | null;
};
type NotificationItem = {
  id: string;
  category: string;
  eventKey: string;
  entityType: string | null;
  entityId: string | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
  target: { href: string; label: string } | null;
  interaction: SocialNotificationPresentation | null;
  actor: {
    id: string;
    nickname: string;
    initials: string;
    avatarUrl: string | null;
    following: boolean;
    followsYou: boolean;
    campusAccessStatus: "unverified" | "pending" | "needs_changes" | "approved" | "rejected" | "revoked";
    identityMark: IdentityMarkViewModel | null;
  } | null;
  coauthorInvitation: {
    postId: string;
    accountId: string;
    status: "pending" | "accepted" | "declined" | "left" | "cancelled";
  } | null;
};
type NotificationPage = {
  items: NotificationItem[];
  nextCursor: string | null;
  unreadTotal: number;
};

function notificationCategoryLabel(category: string) {
  const normalized = normalizeNotificationFilter(category);
  if (normalized === "interactions") return "互动";
  if (normalized === "announcements") return "公告";
  return "系统";
}

function MessageListSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div
      aria-label="正在加载消息"
      className={compact ? "grid gap-3 py-4" : "overflow-hidden rounded-[20px] bg-card"}
    >
      {[0, 1, 2, 3].map((item) => (
        <div
          key={item}
          className={compact ? "flex items-end gap-2" : "flex min-h-[76px] items-center gap-3 border-b border-border/45 px-3.5 last:border-b-0"}
        >
          <span className="size-11 shrink-0 animate-pulse rounded-full bg-secondary" />
          <div className={compact ? "grid max-w-[72%] flex-1 gap-2" : "grid min-w-0 flex-1 gap-2"}>
            <span className="h-3 w-24 animate-pulse rounded-full bg-secondary" />
            <span className={compact ? "h-14 animate-pulse rounded-[18px] bg-secondary/70" : "h-3 w-4/5 animate-pulse rounded-full bg-secondary/70"} />
          </div>
          {!compact ? <span className="h-3 w-10 animate-pulse rounded-full bg-secondary/60" /> : null}
        </div>
      ))}
    </div>
  );
}

function taskCardFromMetadata(metadata: Record<string, unknown> | undefined) {
  const task = metadata?.task;
  if (!task || typeof task !== "object") return null;
  const record = task as Record<string, unknown>;
  if (
    typeof record.taskId !== "string" ||
    typeof record.taskType !== "string" ||
    typeof record.title !== "string" ||
    typeof record.status !== "string" ||
    typeof record.href !== "string"
  ) return null;
  if (!["market", "errand", "skills", "buddy", "lost"].includes(record.taskType)) return null;
  return record as MessageTaskCardViewModel;
}

const contentCardTypes: MessageContentCardViewModel["contentType"][] = [
  "post",
  "market",
  "errand",
  "buddy",
  "skills",
  "lost",
  "treehole",
  "topic",
];
const contentCardTones: MessageContentCardViewModel["coverTone"][] = [
  "teal",
  "blue",
  "gold",
  "coral",
  "mint",
];

function contentCardFromMetadata(
  metadata: Record<string, unknown> | undefined,
): MessageContentCardViewModel | null {
  const value = metadata?.contentCard;
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.contentId !== "string" ||
    typeof record.contentType !== "string" ||
    !contentCardTypes.includes(
      record.contentType as MessageContentCardViewModel["contentType"],
    ) ||
    typeof record.title !== "string" ||
    typeof record.summary !== "string" ||
    typeof record.authorName !== "string" ||
    typeof record.coverTone !== "string" ||
    !contentCardTones.includes(
      record.coverTone as MessageContentCardViewModel["coverTone"],
    ) ||
    typeof record.href !== "string" ||
    !record.href.startsWith("/posts/")
  ) {
    return null;
  }
  return {
    contentId: record.contentId,
    contentType: record.contentType as MessageContentCardViewModel["contentType"],
    title: record.title,
    summary: record.summary,
    authorName: record.authorName,
    coverTone: record.coverTone as MessageContentCardViewModel["coverTone"],
    href: record.href,
  };
}

function messageSummary(message: Pick<Message, "body" | "kind" | "metadata"> | null | undefined) {
  if (!message) return "还没有消息";
  const task = taskCardFromMetadata(message.metadata);
  if (message.kind === "task" && task) return `${task.status} · ${task.title}`;
  const contentCard = contentCardFromMetadata(message.metadata);
  if (message.kind === "content" && contentCard) return `[分享] ${contentCard.title}`;
  return message.body || "[图片]";
}

const ServerMessageCenterNavigation = memo(
  function ServerMessageCenterNavigation({
    section,
    chatFilter,
    notificationFilter,
    onSectionChange,
    onChatFilterChange,
    onNotificationFilterChange,
  }: {
    section: MessageCenterSection;
    chatFilter: MessageChatFilter;
    notificationFilter: MessageNotificationFilter;
    onSectionChange: (section: MessageCenterSection) => void;
    onChatFilterChange: (filter: MessageChatFilter) => void;
    onNotificationFilterChange: (filter: MessageNotificationFilter) => void;
  }) {
    const { summary } = useUnreadSummary();

    return (
      <MessageCenterNavigation
        section={section}
        chatFilter={chatFilter}
        notificationFilter={notificationFilter}
        counts={summary}
        onSectionChange={onSectionChange}
        onChatFilterChange={onChatFilterChange}
        onNotificationFilterChange={onNotificationFilterChange}
      />
    );
  },
);

export function ServerMessagesClient() {
  const platformRuntime = usePlatformRuntime();
  const router = useRouter();
  const search = useSearchParams();
  const queryClient = useQueryClient();
  const {
    section,
    selectSection,
    visited: visitedSections,
  } = useMessageCenterSection(search.get("mode"), search.get("type"));
  const bootstrap = useAppBootstrap();
  const refreshUnread = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["unread-summary"] }),
    [queryClient],
  );
  const conversations = useQuery({
    queryKey: ["conversations"],
    queryFn: () => apiRequest<Conversation[]>("/api/conversations"),
    refetchInterval: () =>
      section === "chat" && globalThis.document?.visibilityState === "visible"
        ? 30_000
        : false,
    refetchOnWindowFocus: true,
  });
  const archivedConversations = useQuery({
    queryKey: ["conversations", "archived"],
    queryFn: () => apiRequest<Conversation[]>("/api/conversations?archived=1"),
    enabled: section === "chat",
    refetchOnWindowFocus: true,
  });
  const activeId = search.get("conversation") ?? "";
  const [draft, setDraft] = useState("");
  const draftValueRef = useRef("");
  const lastReadReportedRef = useRef<string | null>(null);
  const lastSendOptimisticIdRef = useRef<string | null>(null);
  const prevActiveIdRef = useRef<string | null>(null);
  const draftByConversationRef = useRef<Record<string, string>>({});
  const pendingByConversationRef = useRef<Record<string, PendingMessage[]>>({});
  const emojiPanelRef = useRef<HTMLDivElement | null>(null);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [previewAttachmentId, setPreviewAttachmentId] = useState("");
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const attachmentUrlsRef = useRef(new Map<string, string>());
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [notice, setNotice] = useState("");
  const [recalledBodies, setRecalledBodies] = useState<Record<string, string>>({});
  const [emojiOpen, setEmojiOpen] = useState(false);
  // 点面板外部关闭表情面板（抖音式），面板内与开关按钮除外。
  useEffect(() => {
    if (!emojiOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (emojiPanelRef.current?.contains(target)) return;
      if (target.closest?.("[data-emoji-toggle]")) return;
      setEmojiOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [emojiOpen]);
  const [emojiTab, setEmojiTab] = useState<"emoji" | "fav">("emoji");
  const [recentEmoji, setRecentEmoji] = useState<string[]>(() =>
    readStoredJson<string[]>(RECENT_EMOJI_KEY, []),
  );
  const [stickerFavorites, setStickerFavorites] = useState<StickerFavorite[]>(() =>
    readStoredJson<StickerFavorite[]>(STICKER_FAVORITES_KEY, []),
  );
  const [pageVisible, setPageVisible] = useState(true);
  const [chatFilter, setChatFilter] = useState<MessageChatFilter>("all");
  const [notificationFilter, setNotificationFilter] =
    useState<MessageNotificationFilter>("all");
  const [selectedNotification, setSelectedNotification] =
    useState<NotificationItem | null>(null);
  const [conversationMenuId, setConversationMenuId] = useState("");
  const [messageMenuId, setMessageMenuId] = useState("");
  const [reportTarget, setReportTarget] = useState<ReportFlowTarget | null>(
    null,
  );
  const [blockTarget, setBlockTarget] = useState<{
    id: string;
    name: string;
    conversationId: string;
  } | null>(null);
  const [messageSearchOpen, setMessageSearchOpen] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState("");
  const [sharedMediaOpen, setSharedMediaOpen] = useState(false);
  const [workflowConfirmAction, setWorkflowConfirmAction] =
    useState<WorkflowActionPresentation | null>(null);
  const [contactRemarkTarget, setContactRemarkTarget] =
    useState<NetworkContactViewModel | null>(null);
  const [contactRemarkDraft, setContactRemarkDraft] = useState("");
  const contacts = useQuery({
    queryKey: ["network", "contacts"],
    queryFn: () =>
      apiRequest<NetworkContactViewModel[]>("/api/network/contacts"),
    enabled: visitedSections.contacts,
    staleTime: 15_000,
  });
  const active =
    conversations.data?.find((item) => item.id === activeId) ??
    archivedConversations.data?.find((item) => item.id === activeId) ?? null;
  const activeActingAccountId =
    search.get("account") ?? active?.actingAccountId ?? null;
  const activeWorkflowId =
    search.get("workflow") ?? active?.activeWorkflowId ?? null;
  // 聊天轮询节奏：有新消息或正在输入时 3 秒；安静一段时间后逐步放慢，
  // 减少无意义请求。任何新消息、输入、发送都会立刻回到 3 秒。
  const chatActivityRef = useRef(Date.now());
  const markChatActivity = useCallback(() => {
    chatActivityRef.current = Date.now();
  }, []);
  const chatPollDelay = useCallback(
    () => nextChatPollDelay(Date.now() - chatActivityRef.current),
    [],
  );
  const activeWorkflow = useQuery({
    queryKey: ["workflow", activeWorkflowId],
    queryFn: () =>
      apiRequest<WorkflowApiItem>(`/api/workflows/${activeWorkflowId}`),
    enabled: Boolean(activeId && activeWorkflowId),
    refetchInterval: () =>
      section === "chat" && globalThis.document?.visibilityState === "visible"
        ? chatPollDelay()
        : false,
    refetchOnWindowFocus: true,
  });
  const activeWorkflowView = activeWorkflow.data
    ? createWorkflowTaskViewModel(activeWorkflow.data)
    : null;

  useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState === "visible");
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  function revokeAttachmentUrl(id: string) {
    const url = attachmentUrlsRef.current.get(id);
    if (url) URL.revokeObjectURL(url);
    attachmentUrlsRef.current.delete(id);
  }

  function clearComposerAttachments() {
    setAttachments((current) => {
      current.forEach((attachment) => revokeAttachmentUrl(attachment.id));
      return [];
    });
    setPreviewAttachmentId("");
    if (attachmentInputRef.current) attachmentInputRef.current.value = "";
  }

  function removeAttachment(id: string) {
    setAttachments((current) =>
      current.filter((attachment) => {
        if (attachment.id !== id) return true;
        revokeAttachmentUrl(attachment.id);
        return false;
      }),
    );
    setPending((items) =>
      items.map((item) => ({
        ...item,
        attachments: item.attachments.filter(
          (attachment) => attachment.id !== id,
        ),
        media: item.media.filter((media) => media.id !== id),
      })),
    );
    setPreviewAttachmentId((current) => (current === id ? "" : current));
  }

  async function addAttachments(selected: File[]) {
    if (!selected.length) return;
    const staticPhotos = selected.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type));
    const rejected = selected.length - staticPhotos.length;
    const prepared: File[] = [];
    for (const file of staticPhotos) prepared.push(await compressImageForUpload(file));
    // 先在 updater 外生成 id/objectURL：StrictMode 双调用 updater 时不再泄漏 URL。
    const entries = prepared.map((file) => {
      const id = crypto.randomUUID();
      const localUrl = URL.createObjectURL(file);
      attachmentUrlsRef.current.set(id, localUrl);
      return { id, file, localUrl, status: "ready" as const, error: null };
    });
    setAttachments((current) => {
      const remaining = Math.max(0, 9 - current.length);
      const accepted = entries.slice(0, remaining);
      entries.slice(remaining).forEach((entry) => revokeAttachmentUrl(entry.id));
      return [...current, ...accepted];
    });
    if (rejected > 0) {
      setNotice("聊天仅支持静态照片（JPG/PNG/WebP）；动图或视频请改发静态图片。");
    } else if (prepared.length > 9) {
      setNotice("每条消息最多发送 9 张图片，超出的图片未加入。");
    } else {
      setNotice("");
    }
  }

  function updateAttachmentStatus(
    id: string,
    status: ComposerAttachment["status"],
    error: string | null = null,
  ) {
    const update = (attachment: ComposerAttachment) =>
      attachment.id === id ? { ...attachment, status, error } : attachment;
    setAttachments((current) => current.map(update));
    setPending((items) =>
      items.map((item) => ({
        ...item,
        attachments: item.attachments.map(update),
      })),
    );
  }

  useEffect(
    () => () => {
      attachmentUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      attachmentUrlsRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    // 草稿与失败气泡按会话保留：切会话不丢草稿、不丢可重发的失败消息。
    const prev = prevActiveIdRef.current;
    if (prev && prev !== activeId) {
      draftByConversationRef.current[prev] = draftValueRef.current;
      pendingByConversationRef.current[prev] = pending;
    }
    prevActiveIdRef.current = activeId;
    const nextDraft = activeId ? (draftByConversationRef.current[activeId] ?? "") : "";
    draftValueRef.current = nextDraft;
    setDraft(nextDraft);
    setPending(activeId ? (pendingByConversationRef.current[activeId] ?? []) : []);
    clearComposerAttachments();
    setReplyTo(null);
    setMentionIds([]);
  }, [activeId]);
  const messages = useInfiniteQuery({
    queryKey: ["conversation", activeId, "messages"],
    queryFn: ({ pageParam }) =>
      apiRequest<MessagePage>(
        `/api/conversations/${activeId}/messages?limit=40${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.olderCursor ?? undefined,
    enabled: Boolean(activeId),
    // 不在这里定时轮询：无限列表重拉会把已加载的每一页历史都重新请求一遍。
    // 新消息由下面的「最新一页」轮询合并进来。
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    if (!activeId || section !== "chat" || !messages.isSuccess) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const queryKey = ["conversation", activeId, "messages"] as const;
    const tick = async () => {
      if (globalThis.document?.visibilityState === "visible") {
        try {
          const latest = await apiRequest<MessagePage>(
            `/api/conversations/${activeId}/messages?limit=40`,
          );
          if (cancelled) return;
          const current =
            queryClient.getQueryData<InfiniteData<MessagePage>>(queryKey);
          const merged = mergeLatestMessagePage(current, latest);
          if (merged === "gap") {
            markChatActivity();
            void messages.refetch();
          } else if (merged) {
            markChatActivity();
            queryClient.setQueryData(queryKey, merged);
          }
        } catch {
          // 网络抖动时保持当前列表，下一轮再试
        }
      }
      if (!cancelled) timer = setTimeout(tick, chatPollDelay());
    };
    timer = setTimeout(tick, chatPollDelay());
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // messages.refetch 引用稳定；只在会话、分区或首屏加载状态变化时重启轮询
  }, [activeId, section, messages.isSuccess, queryClient, chatPollDelay, markChatActivity]);
  useEffect(() => {
    markChatActivity();
  }, [activeId, markChatActivity]);
  const members = useQuery({
    queryKey: ["conversation", activeId, "members"],
    queryFn: () =>
      apiRequest<ConversationMember[]>(
        `/api/conversations/${activeId}/members`,
      ),
    enabled: Boolean(activeId) && active?.type === "group",
  });
  const notifications = useInfiniteQuery({
    queryKey: ["notifications"],
    queryFn: ({ pageParam }) =>
      apiRequest<NotificationPage>(
        `/api/notifications?limit=30${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: visitedSections.notifications,
    refetchInterval: () =>
      section === "notifications" &&
      globalThis.document?.visibilityState === "visible"
        ? 30_000
        : false,
    refetchOnWindowFocus: true,
  });
  useMeaningfulUi(
    section === "notifications"
      ? !notifications.isLoading
      : section === "contacts"
        ? !contacts.isLoading
        : !conversations.isLoading,
    "/messages",
  );
  const persistedMessages = useMemo(() => {
    const pages = messages.data?.pages ?? [];
    return [...pages].reverse().flatMap((page) => page.items);
  }, [messages.data?.pages]);
  const notificationItems = useMemo(
    () => notifications.data?.pages.flatMap((page) => page.items) ?? [],
    [notifications.data?.pages],
  );
  const markNotificationsRead = useMutation({
    mutationFn: (input: { id?: string; all?: boolean }) =>
      apiRequest("/api/notifications", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onMutate: async (input) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["notifications"] }),
        queryClient.cancelQueries({ queryKey: ["unread-summary"] }),
      ]);
      const previousNotifications =
        queryClient.getQueryData<InfiniteData<NotificationPage>>([
          "notifications",
        ]);
      const previousUnread =
        queryClient.getQueryData<UnreadSummary>(["unread-summary"]);
      const selected = previousNotifications?.pages
        .flatMap((page) => page.items)
        .find((item) => item.id === input.id);
      const decrement = input.all
        ? previousNotifications?.pages[0]?.unreadTotal ?? 0
        : selected && !selected.readAt
          ? 1
          : 0;
      const now = new Date().toISOString();
      queryClient.setQueryData<InfiniteData<NotificationPage>>(
        ["notifications"],
        (current) =>
          current
            ? {
                ...current,
                pages: current.pages.map((page) => ({
                  ...page,
                  unreadTotal: Math.max(0, page.unreadTotal - decrement),
                  items: page.items.map((item) =>
                    input.all || item.id === input.id
                      ? { ...item, readAt: item.readAt ?? now }
                      : item,
                  ),
                })),
              }
            : current,
      );
      queryClient.setQueryData<UnreadSummary>(
        ["unread-summary"],
        (current) => {
          if (!current || !decrement) return current;
          const category = selected
            ? normalizeNotificationFilter(selected.category)
            : null;
          return {
            ...current,
            total: Math.max(0, current.total - decrement),
            notifications: Math.max(0, current.notifications - decrement),
            notificationByCategory: input.all
              ? { interactions: 0, announcements: 0, system: 0 }
              : {
                  ...current.notificationByCategory,
                  ...(category
                    ? {
                        [category]: Math.max(
                          0,
                          current.notificationByCategory[category] - 1,
                        ),
                      }
                    : {}),
                },
          };
        },
      );
      return { previousNotifications, previousUnread };
    },
    onError: (_error, _input, context) => {
      queryClient.setQueryData(
        ["notifications"],
        context?.previousNotifications,
      );
      queryClient.setQueryData(["unread-summary"], context?.previousUnread);
      setNotice("已读状态保存失败，请稍后重试。");
    },
    onSuccess: (_result, input) => {
      if (input.all) setNotice("已全部读完，新的通知仍会正常提醒你。");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["unread-summary"] });
    },
  });
  const updateConversationSettings = useMutation({
    mutationFn: (input: {
      conversationId: string;
      pinned?: boolean;
      muted?: boolean;
      archived?: boolean;
    }) =>
      apiRequest<{
        conversationId: string;
        pinned: boolean;
        muted: boolean;
        archivedAt: string | null;
      }>(
        "/api/conversations",
        { method: "PATCH", body: JSON.stringify(input) },
      ),
    onSuccess: (result, input) => {
      queryClient.setQueryData<Conversation[]>(["conversations"], (current) =>
        input.archived
          ? current?.filter((item) => item.id !== result.conversationId) ?? []
          : current?.map((item) =>
              item.id === result.conversationId
                ? { ...item, pinned: result.pinned, muted: result.muted }
                : item,
            ) ?? [],
      );
      void refreshUnread();
      setConversationMenuId((current) =>
        current === result.conversationId ? "" : current,
      );
      if (input.archived && activeId === result.conversationId) {
        router.replace("/messages?mode=chat");
      }
    },
    onError: (error) => {
      setNotice(error instanceof Error ? error.message : "会话设置保存失败。");
    },
  });
  const updateCoauthorInvitation = useMutation({
    mutationFn: (input: {
      notificationId: string;
      postId: string;
      accountId: string;
      action: "accept" | "decline";
    }) =>
      apiRequest(
        `/api/posts/${encodeURIComponent(input.postId)}/coauthors/${encodeURIComponent(input.accountId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ action: input.action }),
        },
      ),
    onSuccess: async (_, input) => {
      setNotice(
        input.action === "accept"
          ? "已接受共同创作邀请，署名已同步到内容详情。"
          : "已谢绝共同创作邀请。",
      );
      markNotificationsRead.mutate({ id: input.notificationId });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["post"] }),
      ]);
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "共同创作邀请没有更新，请稍后重试。",
      ),
  });
  const updateContactPreference = useMutation({
    mutationFn: (input: {
      userId: string;
      pinned?: boolean;
      remarkName?: string | null;
    }) =>
      apiRequest<NetworkContactPreference>(
        `/api/network/contacts/${input.userId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
            ...(input.remarkName !== undefined
              ? { remarkName: input.remarkName }
              : {}),
          }),
        },
      ),
    onSuccess: (result) => {
      queryClient.setQueryData<NetworkContactViewModel[]>(
        ["network", "contacts"],
        (current) =>
          current?.map((item) => {
            if (item.userId !== result.userId) return item;
            const displayName = result.remarkName || item.nickname;
            return {
              ...item,
              pinned: result.pinned,
              remarkName: result.remarkName,
              displayName,
              sortName: displayName,
            };
          }) ?? [],
      );
      setContactRemarkTarget(null);
      setContactRemarkDraft("");
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "联系人设置没有保存。",
      ),
  });
  const openContactConversation = useMutation({
    mutationFn: (item: NetworkContactViewModel) =>
      apiRequest<{
        id: string;
        requestStatus: string;
        actingAccountId?: string | null;
      }>(
        "/api/conversations",
        {
          method: "POST",
          body: JSON.stringify(
            item.accountId
              ? { targetAccountId: item.accountId }
              : { targetUserId: item.userId },
          ),
        },
      ),
    onSuccess: async (result) => {
      await conversations.refetch();
      router.push(
        `/messages?mode=chat&conversation=${encodeURIComponent(result.id)}${
          result.actingAccountId
            ? `&account=${encodeURIComponent(result.actingAccountId)}`
            : ""
        }`,
      );
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "无法创建会话。",
      ),
  });
  const messageRequest = useMutation({
    mutationFn: (action: "accept" | "reject") => {
      if (!activeId) throw new Error("会话不存在。");
      return apiRequest<{
        id: string;
        requestStatus: "accepted" | "rejected";
      }>(`/api/conversations/${activeId}/request`, {
        method: "PATCH",
        body: JSON.stringify({ action, actingAccountId: activeActingAccountId }),
      });
    },
    onSuccess: async (result) => {
      setNotice(
        result.requestStatus === "accepted"
          ? "已接受消息请求，现在可以继续交流。"
          : "已拒绝并归档这次消息请求。",
      );
      await conversations.refetch();
      if (result.requestStatus === "rejected") {
        router.replace("/messages?mode=chat");
      }
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "消息请求状态没有更新。",
      ),
  });
  const reaction = useMutation({
    mutationFn: (input: { messageId: string; emoji: string }) => {
      if (!activeId) throw new Error("会话不存在。");
      return apiRequest<{
        messageId: string;
        emoji: string;
        reacted: boolean;
        count: number;
      }>(
        `/api/conversations/${activeId}/messages/${input.messageId}/reactions`,
        {
          method: "POST",
          body: JSON.stringify({ emoji: input.emoji }),
        },
      );
    },
    onSuccess: (result) => {
      queryClient.setQueryData<InfiniteData<MessagePage>>(
        ["conversation", activeId, "messages"],
        (current) =>
          current
            ? {
                ...current,
                pages: current.pages.map((page) => ({
                  ...page,
                  items: page.items.map((item) => {
                    if (item.id !== result.messageId) return item;
                    const remaining = (item.reactions ?? []).filter(
                      (entry) => entry.emoji !== result.emoji,
                    );
                    return {
                      ...item,
                      reactions: result.count
                        ? [
                            ...remaining,
                            {
                              emoji: result.emoji,
                              count: result.count,
                              reacted: result.reacted,
                            },
                          ]
                        : remaining,
                    };
                  }),
                })),
              }
            : current,
      );
      setMessageMenuId("");
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "消息回应失败。",
      ),
  });
  const deleteMessage = useMutation({
    mutationFn: async (messageId: string) => {
      if (!activeId) throw new Error("会话不存在。");
      return apiRequest<{ id: string; deletedAt: string }>(
        `/api/conversations/${activeId}/messages/${messageId}`,
        { method: "DELETE" },
      );
    },
    onSuccess: async () => {
      setMessageMenuId("");
      setNotice("消息已删除。");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["conversation", activeId, "messages"] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
      ]);
    },
    onError: (error) => {
      setNotice(error instanceof Error ? error.message : "消息删除失败。");
    },
  });

  const recallMessage = useMutation({
    mutationFn: (messageId: string) => {
      if (!activeId) throw new Error("会话不存在。");
      return apiRequest(
        `/api/conversations/${activeId}/messages/${messageId}/recall`,
        { method: "POST" },
      );
    },
    onSuccess: async (_result, messageId) => {
      const pages = queryClient.getQueryData<InfiniteData<MessagePage>>([
        "conversation",
        activeId,
        "messages",
      ]);
      const recalled = pages?.pages
        .flatMap((page) => page.items)
        .find((item) => item.id === messageId);
      if (recalled?.body) {
        setRecalledBodies((current) => ({ ...current, [messageId]: recalled.body }));
      }
      setMessageMenuId("");
      setNotice("消息已撤回。");
      await Promise.all([messages.refetch(), conversations.refetch()]);
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "消息撤回失败。",
      ),
  });
  const sendSticker = useMutation({
    mutationFn: (favorite: StickerFavorite) => {
      if (!activeId) throw new Error("会话不存在。");
      return apiRequest(`/api/conversations/${activeId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          body: STICKER_BODY,
          mediaIds: [favorite.mediaId],
          idempotencyKey: crypto.randomUUID(),
          actingAccountId: activeActingAccountId,
        }),
      });
    },
    onSuccess: () => {
      setEmojiOpen(false);
      markChatActivity();
      void messages.refetch();
      void conversations.refetch();
    },
    onError: (error) =>
      setNotice(error instanceof ApiClientError ? error.message : "表情发送失败。"),
  });
  const addStickerFavorite = (favorite: StickerFavorite) => {
    setStickerFavorites((current) => {
      const next = [
        favorite,
        ...current.filter((item) => item.mediaId !== favorite.mediaId),
      ].slice(0, 60);
      writeStoredJson(STICKER_FAVORITES_KEY, next);
      return next;
    });
  };
  const rememberEmoji = (emoji: string) => {
    setRecentEmoji((current) => {
      const next = pushRecent(current, emoji);
      writeStoredJson(RECENT_EMOJI_KEY, next);
      return next;
    });
  };
  // 抖音式「对方正在输入…」：输入框有文字时每 3 秒上报一次，清空/离开即停止。
  // draft 走 ref：每键重启 effect 会让对方指示闪烁并放大请求量。
  useEffect(() => {
    if (!activeId || section !== "chat") return;
    const ping = (active: boolean) => {
      void apiRequest(`/api/conversations/${activeId}/typing`, {
        method: "POST",
        body: JSON.stringify({ active }),
      }).catch(() => {});
    };
    if (draftValueRef.current.trim()) ping(true);
    const timer = setInterval(() => ping(Boolean(draftValueRef.current.trim())), 3_000);
    return () => {
      clearInterval(timer);
      ping(false);
    };
  }, [activeId, section]);
  const blockPeer = useMutation({
    mutationFn: (target: { id: string; conversationId: string }) =>
      apiRequest<{ blocked: boolean }>(`/api/profiles/${target.id}/block`, {
        method: "POST",
      }),
    onSuccess: (result, target) => {
      setNotice(
        result.blocked
          ? "已屏蔽该用户，双方关注关系和私信发送权限已更新。"
          : "已解除屏蔽。",
      );
      setConversationMenuId((current) =>
        current === target.conversationId ? "" : current,
      );
      setBlockTarget((current) =>
        current?.id === target.id && current.conversationId === target.conversationId
          ? null
          : current,
      );
      if (result.blocked) {
        updateConversationSettings.mutate({
          conversationId: target.conversationId,
          archived: true,
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["profile", target.id] });
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "屏蔽操作失败。",
      ),
  });
  const workflowAction = useMutation({
    mutationFn: (presentation: WorkflowActionPresentation) => {
      if (!activeWorkflowId) throw new Error("协作事项不存在。");
      return apiRequest(`/api/workflows/${activeWorkflowId}/actions`, {
        method: "POST",
        body: JSON.stringify({
          action: presentation.action,
          idempotencyKey: `workflow-action:${activeWorkflowId}:${presentation.action}:${crypto.randomUUID()}`,
        }),
      });
    },
    onSuccess: async (_, presentation) => {
      setWorkflowConfirmAction(null);
      setNotice(`${presentation.label}已同步给双方。`);
      await Promise.all([
        activeWorkflow.refetch(),
        messages.refetch(),
        queryClient.invalidateQueries({ queryKey: ["workflow-tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        queryClient.invalidateQueries({ queryKey: ["unread-summary"] }),
      ]);
      broadcastCommunitySync({ type: "unread.changed" });
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "状态没有更新，请稍后重试。",
      ),
  });

  function beginWorkflowAction(presentation: WorkflowActionPresentation) {
    if (presentation.action === "accept") {
      workflowAction.mutate(presentation);
      return;
    }
    setWorkflowConfirmAction(presentation);
  }

  useEffect(() => {
    const target = search.get("user");
    const targetAccount = search.get("targetAccount");
    if ((!target && !targetAccount) || activeId) return;
    apiRequest<{ id: string; actingAccountId?: string | null }>("/api/conversations", {
      method: "POST",
      body: JSON.stringify(
        targetAccount
          ? {
              targetAccountId: targetAccount,
              actingAccountId: search.get("account"),
            }
          : { targetUserId: target },
      ),
    })
      .then((result) => {
        router.replace(
          `/messages?mode=chat&conversation=${encodeURIComponent(result.id)}${
            result.actingAccountId
              ? `&account=${encodeURIComponent(result.actingAccountId)}`
              : ""
          }`,
        );
        void conversations.refetch();
      })
      .catch((error) =>
        setNotice(
          error instanceof ApiClientError ? error.message : "无法创建会话。",
        ),
      );
  }, [activeId, conversations, router, search]);

  const send = useMutation({
    mutationFn: async (retry?: PendingMessage) => {
      if (!active) throw new Error("会话不存在。");
      const idempotencyKey = retry?.idempotencyKey ?? crypto.randomUUID();
      const sourceAttachments = (retry?.attachments ?? attachments).map(
        (attachment) => ({ ...attachment }),
      );
      const sourceBody = retry?.body ?? draftValueRef.current.trim();
      const sourceReplyTo = retry?.replyToMessageId ?? replyTo;
      const sourceMentionIds = retry?.pendingMentionIds ?? (active.type === "group" ? mentionIds : []);
      const temp: PendingMessage = {
        id: retry?.id ?? `pending-${idempotencyKey}`,
        kind: sourceReplyTo ? "quote" : sourceAttachments.length ? "image" : "text",
        body: sourceBody,
        metadata: {},
        senderId: "me",
        replyToMessageId: sourceReplyTo,
        createdAt: retry?.createdAt ?? new Date().toISOString(),
        sender: {
          id: "me",
          accountId: activeActingAccountId,
          nickname: "我",
          initials: "我",
          avatarMediaId: null,
          avatarUrl: null,
          profileHref: null,
          campusAccessStatus: "unverified",
          identityMark: null,
        },
        media: sourceAttachments.map((attachment) => ({
          id: attachment.id,
          publicUrl: attachment.localUrl,
        })),
        pending: true,
        failed: false,
        idempotencyKey,
        attachments: sourceAttachments.map((attachment) => ({
          ...attachment,
          status: "uploading",
          error: null,
        })),
        pendingMentionIds: sourceMentionIds,
      };
      setPending((items) => {
        const exists = items.some((item) => item.id === temp.id);
        return exists
          ? items.map((item) => (item.id === temp.id ? temp : item))
          : [...items, temp];
      });
      lastSendOptimisticIdRef.current = temp.id;
      const mediaIds: string[] = [];
      for (const attachment of sourceAttachments) {
        updateAttachmentStatus(attachment.id, "uploading");
        try {
          mediaIds.push(
            (await uploadServerImage(attachment.file, "message")).id,
          );
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "图片上传失败。";
          updateAttachmentStatus(attachment.id, "failed", message);
          await Promise.allSettled(
            mediaIds.map((mediaId) =>
              apiRequest("/api/media/delete", {
                method: "POST",
                body: JSON.stringify({ mediaId }),
              }),
            ),
          );
          throw new MessageAttachmentUploadError(
            sourceBody
              ? "图片上传失败。你可以移除失败图片后仅发送文字。"
              : "图片上传失败，请移除后重试。",
            temp.id,
          );
        }
      }
      await apiRequest(`/api/conversations/${active.id}/messages`, {
        method: "POST",
        body: JSON.stringify({
          body: sourceBody,
          mediaIds,
          replyToMessageId: sourceReplyTo,
          mentions: sourceMentionIds,
          idempotencyKey,
          actingAccountId: activeActingAccountId,
        }),
      });
      return {
        tempId: temp.id,
        attachmentIds: sourceAttachments.map((attachment) => attachment.id),
        body: sourceBody,
        replyToMessageId: sourceReplyTo,
        mentionIds: sourceMentionIds,
        retry: Boolean(retry),
      };
    },
    onSuccess: ({
      tempId,
      attachmentIds,
      body,
      replyToMessageId,
      mentionIds: sentMentionIds,
      retry,
    }) => {
      setPending((items) => items.filter((item) => item.id !== tempId));
      markChatActivity();
      attachmentIds.forEach(revokeAttachmentUrl);
      if (!retry) {
        if (draftValueRef.current.trim() === body) {
          draftValueRef.current = "";
          setDraft((current) => (current.trim() === body ? "" : current));
        }
        setAttachments((current) =>
          current.filter((attachment) => !attachmentIds.includes(attachment.id)),
        );
        setReplyTo((current) =>
          current === replyToMessageId ? null : current,
        );
        setMentionIds((current) =>
          current.length === sentMentionIds.length &&
          current.every((id, index) => id === sentMentionIds[index])
            ? []
            : current,
        );
        setMentionOpen(false);
        setPreviewAttachmentId("");
        if (attachmentInputRef.current) attachmentInputRef.current.value = "";
      }
      void messages.refetch();
      void conversations.refetch();
      void refreshUnread();
      broadcastCommunitySync({ type: "unread.changed" });
    },
    onError: (error, retry) => {
      // 图片上传失败属附件级失败：撤掉乐观气泡、保留草稿与失败附件供移除后重发；
      // 网络发送失败才保留气泡标记 failed 供点按重发，且只标记本次发送的那条。
      const failedId =
        retry?.id ??
        (error instanceof MessageAttachmentUploadError ? error.optimisticId : lastSendOptimisticIdRef.current);
      if (error instanceof MessageAttachmentUploadError && !retry) {
        setPending((items) => items.filter((item) => item.id !== failedId));
      } else {
        setPending((items) =>
          items.map((item) =>
            item.id === failedId ? { ...item, pending: false, failed: true } : item,
          ),
        );
      }
      setNotice(error instanceof Error ? error.message : "消息发送失败。");
    },
  });
  const allMessages = useMemo(
    () => [...persistedMessages, ...pending],
    [pending, persistedMessages],
  );
  const viewerId = bootstrap.data?.viewer?.id;
  const isOwnMessage = (message: (typeof allMessages)[number]) =>
    message.senderId === "me" ||
    message.senderId === viewerId ||
    Boolean(
      message.sender.accountId &&
        activeActingAccountId &&
        message.sender.accountId === activeActingAccountId,
    );
  const headPage = messages.data?.pages[0];
  const peerReadMessageId = headPage?.peerReadMessageId ?? null;
  const peerTyping = Boolean(headPage?.peerTyping) && active?.type === "dm";
  const peerReadIndex = peerReadMessageId
    ? allMessages.findIndex((item) => item.id === peerReadMessageId)
    : -1;
  let lastOwnIndex = -1;
  for (let i = allMessages.length - 1; i >= 0; i -= 1) {
    const item = allMessages[i];
    if (isOwnMessage(item) && !item.pending && !item.failed && !item.recalledAt) {
      lastOwnIndex = i;
      break;
    }
  }
  // 同一个人 5 分钟内连续发的普通消息算一组：只在最后一条显示时间和头像
  const sameMessageRun = (
    first: (typeof allMessages)[number] | undefined,
    second: (typeof allMessages)[number] | undefined,
  ) =>
    Boolean(
      first &&
        second &&
        first.kind !== "task" &&
        second.kind !== "task" &&
        first.kind !== "content" &&
        second.kind !== "content" &&
        isOwnMessage(first) === isOwnMessage(second) &&
        (isOwnMessage(first) || first.senderId === second.senderId) &&
        Math.abs(new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime()) < 5 * 60_000,
    );
  const allMessageIds = useMemo(
    () => allMessages.map((message) => message.id),
    [allMessages],
  );
  const loadOlderMessages = useCallback(() => {
    if (!messages.hasNextPage || messages.isFetchingNextPage) return;
    chatScrollBeforeLoadOlderRef.current?.();
    void messages.fetchNextPage();
  }, [messages]);
  const chatScroll = useChatScroll({
    conversationId: activeId,
    messageIds: allMessageIds,
    loading: messages.isLoading,
    lastIsOwnPending: Boolean(allMessages.at(-1)?.pending),
    onReachTop: loadOlderMessages,
  });
  const chatScrollBeforeLoadOlderRef = useRef(chatScroll.beforeLoadOlder);
  chatScrollBeforeLoadOlderRef.current = chatScroll.beforeLoadOlder;
  useEffect(() => {
    const latest = persistedMessages.at(-1);
    if (section !== "chat" || !pageVisible || !latest || !activeId || !active) return;
    // 上翻历史时未读pill>0：用户没看到的新消息不应被上报已读。
    if (chatScroll.unseenCount > 0) return;
    if (lastReadReportedRef.current === latest.id) return;
    void apiRequest(`/api/conversations/${activeId}/read`, {
      method: "POST",
      body: JSON.stringify({ messageId: latest.id }),
    })
      .then(() => {
        lastReadReportedRef.current = latest.id;
        void queryClient.invalidateQueries({ queryKey: ["conversations"] });
        void refreshUnread();
        broadcastCommunitySync({ type: "unread.changed" });
      })
      .catch(() => undefined);
  }, [active, activeId, pageVisible, persistedMessages, queryClient, refreshUnread, section, chatScroll.unseenCount]);
  const menuMessage = allMessages.find((item) => item.id === messageMenuId) ?? null;
  const menuMessageMine = Boolean(
    menuMessage &&
      (menuMessage.senderId === "me" ||
        menuMessage.senderId === bootstrap.data?.viewer?.id ||
        Boolean(
          menuMessage.sender.accountId &&
            activeActingAccountId &&
            menuMessage.sender.accountId === activeActingAccountId,
        )),
  );
  const menuMessageCanRecall = Boolean(
    menuMessageMine &&
      menuMessage &&
      !menuMessage.pending &&
      !menuMessage.failed &&
      !menuMessage.recalledAt &&
      !["system", "task"].includes(menuMessage.kind),
  );
  const retryMessage = pending.find((item) => item.id === messageMenuId && item.failed) ?? null;
  const menuConversation =
    conversations.data?.find((item) => item.id === conversationMenuId) ??
    archivedConversations.data?.find((item) => item.id === conversationMenuId) ?? null;
  const searchedMessages = useMemo(() => {
    const keyword = messageSearchQuery.trim().toLowerCase();
    if (!keyword) return [];
    return allMessages.filter((message) =>
      [message.body, message.sender.nickname]
        .join(" ")
        .toLowerCase()
        .includes(keyword),
    );
  }, [allMessages, messageSearchQuery]);
  const sharedMedia = useMemo(
    () => allMessages.flatMap((message) => message.media),
    [allMessages],
  );
  const messageRequestBlocksComposer = Boolean(
    active?.type === "dm" &&
      active.requestStatus === "pending" &&
      (active.requestDirection === "incoming" ||
        allMessages.some(
          (message) => !message.pending && !message.failed,
        )),
  );

  const conversationInfoSheet = (
    <MockSheet
      open={Boolean(menuConversation)}
      title={menuConversation ? `${menuConversation.title} · 聊天信息` : "聊天信息"}
      description="会话资料与提醒设置"
      surface="solid"
      onClose={() => setConversationMenuId("")}
    >
      {menuConversation ? (
        <div className="grid gap-5 pb-8">
          <section className="grid gap-2">
            <p className="px-1 text-xs font-semibold text-muted-foreground">会话资料</p>
            {menuConversation.type === "dm" && menuConversation.peerId ? (
              <Button asChild variant="ghost" className="h-12 justify-start rounded-[16px] bg-secondary/35">
                <Link href={`/profile/${menuConversation.peerId}`}>
                  <Users className="size-4" />查看同学主页
                </Link>
              </Button>
            ) : (
              <div className="rounded-[16px] bg-secondary/35 p-3 text-sm text-muted-foreground">群成员 {members.data?.length ?? "--"} 人</div>
            )}
            {menuConversation.id === activeId ? (
              <>
                <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px] bg-secondary/35" onClick={() => { setConversationMenuId(""); setMessageSearchOpen(true); }}>
                  <Search className="size-4" />搜索聊天记录
                </Button>
                <Button type="button" variant="ghost" className="h-12 justify-start rounded-[16px] bg-secondary/35" onClick={() => { setConversationMenuId(""); setSharedMediaOpen(true); }}>
                  <Images className="size-4" />共享图片 <span className="ml-auto text-xs text-muted-foreground">{sharedMedia.length}</span>
                </Button>
              </>
            ) : null}
          </section>

          <section className="grid gap-2 border-t border-border/70 pt-4">
            <p className="px-1 text-xs font-semibold text-muted-foreground">聊天设置</p>
            <button
              type="button"
              aria-pressed={menuConversation.pinned}
              className="tap-feedback flex min-h-12 items-center gap-3 rounded-[16px] bg-secondary/35 px-4 text-left text-sm font-semibold"
              onClick={() => updateConversationSettings.mutate({ conversationId: menuConversation.id, pinned: !menuConversation.pinned })}
            >
              <Pin className="size-4" />置顶聊天
              <span className={`ml-auto h-6 w-11 rounded-full p-0.5 transition ${menuConversation.pinned ? "bg-primary" : "bg-muted"}`}><span className={`block size-5 rounded-full bg-white shadow-sm transition ${menuConversation.pinned ? "translate-x-5" : ""}`} /></span>
            </button>
            <button
              type="button"
              aria-pressed={menuConversation.muted}
              className="tap-feedback flex min-h-12 items-center gap-3 rounded-[16px] bg-secondary/35 px-4 text-left text-sm font-semibold"
              onClick={() => updateConversationSettings.mutate({ conversationId: menuConversation.id, muted: !menuConversation.muted })}
            >
              <VolumeX className="size-4" />消息免打扰
              <span className={`ml-auto h-6 w-11 rounded-full p-0.5 transition ${menuConversation.muted ? "bg-primary" : "bg-muted"}`}><span className={`block size-5 rounded-full bg-white shadow-sm transition ${menuConversation.muted ? "translate-x-5" : ""}`} /></span>
            </button>
            <Button
              type="button"
              variant="ghost"
              className="h-12 justify-start rounded-[16px] bg-secondary/35"
              onClick={() =>
                updateConversationSettings.mutate({
                  conversationId: menuConversation.id,
                  archived: !archivedConversations.data?.some((item) => item.id === menuConversation.id),
                })
              }
            >
              <Archive className="size-4" />
              {archivedConversations.data?.some((item) => item.id === menuConversation.id) ? "恢复会话" : "归档会话"}
              <span className="ml-auto text-xs font-normal text-muted-foreground">
                {archivedConversations.data?.some((item) => item.id === menuConversation.id) ? "回到聊天列表" : "新消息会自动恢复"}
              </span>
            </Button>
          </section>
          {menuConversation.type === "dm" && menuConversation.peerId ? (
            <section className="grid gap-2 border-t border-border/70 pt-4">
              <p className="px-1 text-xs font-semibold text-muted-foreground">
                安全操作
              </p>
              <Button
                type="button"
                variant="ghost"
                className="h-12 justify-start rounded-[16px] bg-secondary"
                onClick={() => {
                  setConversationMenuId("");
                  setReportTarget({
                    type: "user",
                    id: menuConversation.peerId!,
                    title: menuConversation.title,
                    summary: "来自私聊会话的用户举报",
                  });
                }}
              >
                <Flag className="size-4" />
                举报该用户
                <span className="ml-auto text-xs font-normal text-muted-foreground">
                  不会自动屏蔽
                </span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-12 justify-start rounded-[16px] bg-destructive/8 text-destructive hover:bg-destructive/12 hover:text-destructive"
                disabled={blockPeer.isPending}
                onClick={() => {
                  setConversationMenuId("");
                  setBlockTarget({
                    id: menuConversation.peerId!,
                    name: menuConversation.title,
                    conversationId: menuConversation.id,
                  });
                }}
              >
                <Ban className="size-4" />
                屏蔽该用户
                <span className="ml-auto text-xs font-normal text-destructive/75">
                  同时归档会话
                </span>
              </Button>
            </section>
          ) : null}
        </div>
      ) : null}
    </MockSheet>
  );

  const messageSearchSheet = (
    <MockSheet open={messageSearchOpen} title="搜索聊天记录" description={active?.title} surface="solid" onClose={() => { setMessageSearchOpen(false); setMessageSearchQuery(""); }}>
      <div className="grid gap-3 pb-8">
        <label className="relative block"><Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input autoFocus value={messageSearchQuery} placeholder="搜索文字或发送者" className="h-12 rounded-full bg-secondary/40 pl-11" onChange={(event) => setMessageSearchQuery(event.target.value)} /></label>
        {messageSearchQuery.trim() ? searchedMessages.length ? searchedMessages.map((message) => <article key={message.id} className="rounded-[16px] bg-secondary/35 p-3"><div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>{message.sender.nickname}</span><time>{formatRelativeTime(message.createdAt)}</time></div><p className="mt-1 text-sm leading-6">{message.body || "[图片]"}</p></article>) : <p className="rounded-[16px] bg-secondary/35 p-4 text-sm text-muted-foreground">没有找到匹配的聊天记录。</p> : <p className="px-1 text-sm text-muted-foreground">输入关键词查找当前已加载的聊天记录。</p>}
      </div>
    </MockSheet>
  );

  const sharedMediaSheet = (
    <MockSheet open={sharedMediaOpen} title="共享图片" description={active?.title} surface="solid" onClose={() => setSharedMediaOpen(false)}>
      <div className="pb-8">{sharedMedia.length ? <RemoteMediaGallery media={sharedMedia} /> : <p className="rounded-[16px] bg-secondary/35 p-4 text-sm text-muted-foreground">这段会话还没有共享图片。</p>}</div>
    </MockSheet>
  );

  const messageActionSheet = (
    <MockSheet
      open={Boolean(menuMessage)}
      title="消息操作"
      description="正文保持清晰，相关操作统一收在这里"
      surface="solid"
      onClose={() => setMessageMenuId("")}
    >
      <div className="grid gap-2 pb-6">
        {menuMessage && !menuMessage.recalledAt ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 justify-start rounded-[16px] bg-secondary/35"
            onClick={() => {
              setReplyTo(menuMessage.id);
              setMessageMenuId("");
            }}
          >
            <Reply className="size-4" />
            引用回复
          </Button>
        ) : null}
        {menuMessage && !menuMessage.recalledAt && menuMessage.body ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 justify-start rounded-[16px] bg-secondary/35"
            onClick={() => {
              void navigator.clipboard?.writeText(menuMessage.body);
              setMessageMenuId("");
              setNotice("已复制消息内容。");
            }}
          >
            <Copy className="size-4" />
            复制
          </Button>
        ) : null}
        {menuMessage && !menuMessage.recalledAt && menuMessage.kind === "image" && menuMessage.media[0]?.publicUrl ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 justify-start rounded-[16px] bg-secondary/35"
            onClick={() => {
              addStickerFavorite({
                mediaId: menuMessage.media[0].id,
                url: menuMessage.media[0].publicUrl ?? "",
              });
              setMessageMenuId("");
              setNotice("已添加到表情，可在表情面板「收藏」里发送。");
            }}
          >
            <Heart className="size-4" />
            添加到表情
          </Button>
        ) : null}
        {menuMessage && !menuMessage.recalledAt && !menuMessage.failed ? (
          <section className="rounded-[16px] bg-secondary/35 p-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <SmilePlus className="size-4" />
              回应这条消息
            </p>
            <div className="mt-2 grid grid-cols-5 gap-1">
              {["👍", "❤️", "😂", "😮", "😢"].map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`回应 ${emoji}`}
                  className="min-h-11 rounded-[12px] bg-card text-lg transition hover:bg-primary/10"
                  disabled={reaction.isPending}
                  onClick={() =>
                    reaction.mutate({ messageId: menuMessage.id, emoji })
                  }
                >
                  {emoji}
                </button>
              ))}
            </div>
          </section>
        ) : null}
        {menuMessageMine && menuMessage && !menuMessage.pending && !menuMessage.failed && !menuMessage.recalledAt && !["system", "task"].includes(menuMessage.kind) ? (
          <Button
            type="button"
            variant="ghost"
            className="h-11 w-full justify-start rounded-xl px-3 text-[15px] text-destructive"
            disabled={deleteMessage.isPending}
            onClick={() => {
              if (window.confirm("确定删除这条消息吗？此操作不可撤销。")) deleteMessage.mutate(menuMessage.id);
            }}
          >
            <Trash2 className="mr-2 size-4" />
            删除消息
          </Button>
        ) : null}
        {menuMessageCanRecall && menuMessage ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 justify-start rounded-[16px] bg-secondary/35"
            disabled={recallMessage.isPending}
            onClick={() => recallMessage.mutate(menuMessage.id)}
          >
            <Undo2 className="size-4" />
            撤回消息
            <span className="ml-auto text-xs font-normal text-muted-foreground">
              双方不再看到原文
            </span>
          </Button>
        ) : null}
        {!menuMessageMine && menuMessage && !menuMessage.failed ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 justify-start rounded-[16px] text-destructive hover:text-destructive"
            onClick={() => {
              setMessageMenuId("");
              setReportTarget({
                type: "message",
                id: menuMessage.id,
                title: `${menuMessage.sender.nickname} 的消息`,
                summary: menuMessage.body || "[图片消息]",
              });
            }}
          >
            <Flag className="size-4" />
            举报这条消息
          </Button>
        ) : null}
        {retryMessage ? (
          <Button
            type="button"
            variant="ghost"
            className="h-12 justify-start rounded-[16px] bg-secondary/35"
            disabled={send.isPending}
            onClick={() => {
              setMessageMenuId("");
              send.mutate(retryMessage);
            }}
          >
            <Send className="size-4" />
            重新发送
          </Button>
        ) : null}
      </div>
    </MockSheet>
  );

  const reportFlow = (
    <ReportFlow
      open={Boolean(reportTarget)}
      target={reportTarget}
      onClose={() => setReportTarget(null)}
      onSubmit={async (input) => {
        if (!reportTarget) throw new Error("举报对象不存在。");
        const receipt = await apiRequest<{
          id: string;
          caseId?: string | null;
        }>("/api/reports", {
          method: "POST",
          body: JSON.stringify({
            targetType: reportTarget.type,
            targetId: reportTarget.id,
            reason: input.reason,
            detail: input.detail,
            idempotencyKey: input.idempotencyKey,
          }),
        });
        setNotice("举报已提交；屏蔽仍是独立操作。");
        return receipt;
      }}
    />
  );

  const blockConfirmDialog = (
    <MockDialog
      open={Boolean(blockTarget)}
      variant="confirm"
      title={`屏蔽 ${blockTarget?.name ?? "该用户"}？`}
      description="屏蔽后将不再展示对方内容，也不能继续私信；当前会话会被归档。"
      onClose={() => setBlockTarget(null)}
      actions={(
        <>
          <Button variant="outline" onClick={() => setBlockTarget(null)}>
            取消
          </Button>
          <Button
            variant="destructive"
            disabled={blockPeer.isPending}
            onClick={() => {
              if (!blockTarget) return;
              blockPeer.mutate(blockTarget);
            }}
          >
            确认屏蔽
          </Button>
        </>
      )}
    />
  );

  const contactRemarkSheet = (
    <MockSheet
      open={Boolean(contactRemarkTarget)}
      title={contactRemarkTarget?.remarkName ? "修改备注名" : "设置备注名"}
      description="备注仅自己可见，用于搜索和辨认联系人。"
      surface="solid"
      onClose={() => {
        setContactRemarkTarget(null);
        setContactRemarkDraft("");
      }}
    >
      <div className="grid gap-4 pb-10">
        <div className="rounded-[18px] bg-secondary/45 p-3">
          <p className="text-sm font-bold">
            {contactRemarkTarget?.displayName ?? "同学"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            当前昵称：{contactRemarkTarget?.nickname ?? "同学"}
          </p>
        </div>
        <label className="grid gap-2">
          <span className="text-sm font-semibold">备注名</span>
          <Input
            value={contactRemarkDraft}
            aria-label="备注名输入框"
            maxLength={32}
            placeholder="给这位同学起一个好记的备注"
            className="h-12 rounded-[18px] bg-secondary/35"
            onChange={(event) => setContactRemarkDraft(event.target.value)}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="secondary"
            className="h-11 rounded-full"
            disabled={
              !contactRemarkTarget?.remarkName ||
              updateContactPreference.isPending
            }
            onClick={() => {
              if (!contactRemarkTarget) return;
              updateContactPreference.mutate({
                userId: contactRemarkTarget.userId,
                remarkName: null,
              });
              setNotice("备注名已清除。");
            }}
          >
            清除备注
          </Button>
          <Button
            type="button"
            className="h-11 rounded-full"
            disabled={
              !contactRemarkDraft.trim() || updateContactPreference.isPending
            }
            onClick={() => {
              if (!contactRemarkTarget) return;
              updateContactPreference.mutate({
                userId: contactRemarkTarget.userId,
                remarkName: contactRemarkDraft.trim(),
              });
              setNotice("备注名已保存。");
            }}
          >
            保存备注
          </Button>
        </div>
      </div>
    </MockSheet>
  );
  const notificationDetailSheet = (
    <MockSheet
      open={Boolean(selectedNotification)}
      title={selectedNotification?.title ?? "通知详情"}
      description={selectedNotification ? `${notificationCategoryLabel(selectedNotification.category)} · ${formatRelativeTime(selectedNotification.createdAt)}` : undefined}
      onClose={() => setSelectedNotification(null)}
      footer={selectedNotification?.target ? (
        <Button
          type="button"
          className="min-h-12 w-full rounded-[14px]"
          onClick={() => {
            const target = selectedNotification.target;
            setSelectedNotification(null);
            if (target) router.push(target.href);
          }}
        >
          {selectedNotification.target.label}
        </Button>
      ) : undefined}
    >
      {selectedNotification ? (
        <div className="space-y-4">
          <p className="whitespace-pre-wrap break-words text-[15px] leading-7 text-foreground">
            {selectedNotification.body}
          </p>
        </div>
      ) : null}
    </MockSheet>
  );

  // Keep every hook above the active-conversation branch. The conversation
  // list arrives asynchronously, so `active` can change from null to a value
  // between renders; hooks below that early return would violate hook order.
  const unreadNotifications =
    notifications.data?.pages[0]?.unreadTotal ??
    notificationItems.filter((item) => !item.readAt).length;
  const selectedInboxAccountId = search.get("account");
  const filteredConversations = useMemo(
    () =>
      (chatFilter === "archived" ? archivedConversations.data ?? [] : conversations.data ?? [])
        .filter(
          (item) =>
            !selectedInboxAccountId ||
            item.actingAccountId === selectedInboxAccountId,
        )
        .filter((item) => chatFilter === "all" || chatFilter === "archived" || item.type === chatFilter)
        .sort((a, b) => {
          const pinDelta = Number(b.pinned) - Number(a.pinned);
          if (pinDelta) return pinDelta;
          const requestDelta =
            Number(
              b.requestStatus === "pending" &&
                b.requestDirection === "incoming",
            ) -
            Number(
              a.requestStatus === "pending" &&
                a.requestDirection === "incoming",
            );
          if (requestDelta) return requestDelta;
          return (
            Date.parse(b.latestMessage?.createdAt ?? "") -
            Date.parse(a.latestMessage?.createdAt ?? "")
          );
        }),
    [archivedConversations.data, chatFilter, conversations.data, selectedInboxAccountId],
  );
  const filteredNotificationItems = useMemo(
    () =>
      notificationItems.filter(
        (item) =>
          notificationFilter === "all" ||
          normalizeNotificationFilter(item.category) === notificationFilter,
      ),
    [notificationFilter, notificationItems],
  );
  const contactPendingId = openContactConversation.isPending
    ? openContactConversation.variables?.userId ?? null
    : updateContactPreference.isPending
      ? updateContactPreference.variables?.userId ?? null
      : null;

  if (active)
    return (
      <div className="fixed inset-0 z-[70] flex min-h-dvh flex-col bg-background">
        <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border/70 bg-card px-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="press size-11 rounded-full"
            aria-label="返回消息列表"
            onClick={() => {
              router.replace("/messages?mode=chat");
            }}
          >
            <ArrowLeft className="size-5" />
          </Button>
          {active.type === "dm" && active.peerId ? (
            <Link
              href={`/profile/${active.peerId}`}
              aria-label={`查看主页：${active.title}`}
              className="tap-feedback shrink-0 rounded-full ring-1 ring-border/40 transition active:scale-95"
            >
              <RemoteAvatar url={active.avatarUrl} initials={active.initials} name={active.title} className="size-9" />
            </Link>
          ) : (
            <CircleAvatar
              name={active.title}
              avatarUrl={active.avatarUrl}
              avatarMediaId={active.avatarMediaId}
              className="size-9 rounded-[11px]"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {active.type === "dm" && active.peerId ? (
                <Link href={`/profile/${active.peerId}`} className="truncate text-[16px] font-bold tap-feedback">
                  {active.title}
                </Link>
              ) : (
                <h1 className="truncate text-[16px] font-bold">{active.title}</h1>
              )}
              {active.type === "dm" ? <IdentityMark status={active.campusAccessStatus} identity={active.identityMark} compact /> : null}
            </div>
            <p className="text-[12px] leading-4 text-muted-foreground">
              {active.type === "dm" ? "私聊" : "群聊"}
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="聊天信息" className="press size-11 shrink-0 rounded-full" onClick={() => setConversationMenuId(active.id)}>
            <MoreHorizontal className="size-5" />
          </Button>
        </header>
        {activeWorkflowView ? (
          <CollaborationContextCard
            summary={activeWorkflowView.collaboration}
            busy={workflowAction.isPending}
            onPrimaryAction={
              activeWorkflowView.primaryAction
                ? () =>
                    beginWorkflowAction(activeWorkflowView.primaryAction!)
                : undefined
            }
          />
        ) : null}
        {active.type === "dm" && active.requestStatus === "pending" ? (
          <section className="border-b border-border/60 bg-card px-4 py-3">
            {active.requestDirection === "incoming" ? (
              <div className="mx-auto flex max-w-[520px] items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">新的消息请求</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    接受后双方才能继续发送消息；也可以直接拒绝。
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={messageRequest.isPending}
                  onClick={() => messageRequest.mutate("reject")}
                >
                  拒绝
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={messageRequest.isPending}
                  onClick={() => messageRequest.mutate("accept")}
                >
                  接受
                </Button>
              </div>
            ) : (
              <p className="mx-auto max-w-[520px] text-center text-xs text-muted-foreground">
                消息请求已发送。对方接受前，你只能发送一条开场消息。
              </p>
            )}
          </section>
        ) : null}
        {active.closedAt ? (
          <p className="border-b border-amber-300/60 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
            圈子已关闭，此群聊仅保留历史消息，不能继续发送。
          </p>
        ) : null}
        <main
          ref={chatScroll.scrollRef}
          onScroll={chatScroll.onScroll}
          onLoadCapture={chatScroll.onMediaLoad}
          data-chat-scroll="true"
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background px-3 pb-4 pt-3 [overflow-anchor:none]"
        >
          {messages.hasNextPage ? (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-[10px]"
                disabled={messages.isFetchingNextPage}
                onClick={loadOlderMessages}
              >
                {messages.isFetchingNextPage ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : null}
                加载更早消息
              </Button>
            </div>
          ) : null}
          {messages.isLoading ? (
            <MessageListSkeleton compact />
          ) : (
            allMessages.map((message, index) => {
              const mine = isOwnMessage(message);
              const previous = allMessages[index - 1];
              const next = allMessages[index + 1];
              const groupedWithPrevious = sameMessageRun(previous, message);
              const groupedWithNext = sameMessageRun(message, next);
              const showTimeDivider =
                !previous ||
                new Date(message.createdAt).getTime() -
                  new Date(previous.createdAt).getTime() >
                  10 * 60_000;
              const spacing = index === 0 ? "" : groupedWithPrevious && !showTimeDivider ? "mt-1" : "mt-3";
              const quoted = message.replyToMessageId
                ? allMessages.find(
                    (item) => item.id === message.replyToMessageId,
                  )
                : null;
              const taskCard = taskCardFromMetadata(message.metadata);
              const contentCard = contentCardFromMetadata(message.metadata);
              const deliveryStatus = message.failed
                ? "failed"
                : message.pending
                  ? "sending"
                  : "sent";
              let node: ReactNode;
              if (message.recalledAt) {
                node = (
                  <p className="msg-in py-1 text-center text-[12px] text-muted-foreground">
                    {mine ? "你撤回了一条消息" : "对方撤回了一条消息"}
                    {mine && recalledBodies[message.id] ? (
                      <button
                        type="button"
                        className="ml-1 text-primary underline-offset-2 hover:underline"
                        onClick={() => {
                          draftValueRef.current = recalledBodies[message.id];
                          setDraft(recalledBodies[message.id]);
                        }}
                      >
                        重新编辑
                      </button>
                    ) : null}
                  </p>
                );
              } else if (message.kind === "task" && taskCard) {
                node = (
                  <CollaborationStatusMessage
                    task={taskCard}
                    timeLabel={formatRelativeTime(message.createdAt)}
                  />
                );
              } else if (message.kind === "content" && contentCard) {
                node = (
                  <ContentCardMessage
                    card={contentCard}
                    mine={mine}
                    timeLabel={formatRelativeTime(message.createdAt)}
                  />
                );
              } else {
                node = (
                <MessageBubble
                  messageId={message.id}
                  mine={mine}
                  group={active.type === "group"}
                  senderName={message.sender.nickname}
                  avatar={
                    !mine && message.sender.profileHref ? (
                      <Link
                        href={message.sender.profileHref}
                        aria-label={`查看主页：${message.sender.nickname}`}
                        className="tap-feedback shrink-0 rounded-full transition active:scale-95"
                      >
                        <RemoteAvatar url={message.sender.avatarUrl} initials={message.sender.initials} name={message.sender.nickname || "我"} className="size-8" />
                      </Link>
                    ) : (
                      <RemoteAvatar url={message.sender.avatarUrl} initials={message.sender.initials} name={message.sender.nickname || "我"} className="size-8" />
                    )
                  }
                  identityMark={!mine && active.type === "group" ? <IdentityMark status={message.sender.campusAccessStatus} identity={message.sender.identityMark} compact /> : null}
                  body={message.body}
                  recalled={false}
                  sticker={isStickerMessage(message.kind, message.body)}
                  bigEmoji={message.kind === "text" && isBigEmoji(message.body)}
                  readReceipt={
                    mine && index === lastOwnIndex
                      ? peerReadMessageId && peerReadIndex >= 0 && index <= peerReadIndex
                        ? "read"
                        : "unread"
                      : null
                  }
                  quote={quoted ? (
                    <p className="mb-2 line-clamp-2 border-l-2 border-current/50 pl-2 text-xs opacity-75">
                      {quoted.recalledAt
                        ? "消息已撤回"
                        : quoted.body || "[图片]"}
                    </p>
                  ) : null}
                  media={message.media.length ? <RemoteMediaGallery media={message.media} displayVariant="thumb" className={isStickerMessage(message.kind, message.body) ? "max-w-[140px]" : "mt-2 max-w-[280px]"} /> : null}
                  reactions={
                    message.reactions?.length
                      ? message.reactions.map((entry) => (
                          <button
                            key={entry.emoji}
                            type="button"
                            aria-pressed={entry.reacted}
                            aria-label={`${entry.emoji} ${entry.count} 个回应`}
                            className={`min-h-7 rounded-full border px-2 text-xs ${
                              entry.reacted
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border bg-card text-muted-foreground"
                            }`}
                            onClick={() =>
                              reaction.mutate({
                                messageId: message.id,
                                emoji: entry.emoji,
                              })
                            }
                          >
                            {entry.emoji} {entry.count}
                          </button>
                        ))
                      : null
                  }
                  timeLabel={formatRelativeTime(message.createdAt)}
                  deliveryStatus={deliveryStatus}
                  onOpenActions={() => setMessageMenuId(message.id)}
                  showMeta={!groupedWithNext}
                  showAvatar={!groupedWithNext}
                  ownAvatar={false}
                />
                );
              }
              return (
                <div key={message.id} className={spacing}>
                  {showTimeDivider ? (
                    <p className={cn("num py-1.5 text-center text-[12px] text-muted-foreground", index > 0 && "mt-2")}>
                      {formatChatDivider(message.createdAt)}
                    </p>
                  ) : null}
                  {node}
                </div>
              );
            })
          )}
          {chatScroll.unseenCount > 0 ? (
            <div className="pointer-events-none sticky bottom-1 z-10 flex justify-center">
              <button
                type="button"
                data-chat-new-messages="true"
                className="new-pill-enter pointer-events-auto inline-flex min-h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-[13px] font-bold text-background shadow-lg transition-transform active:scale-95"
                onClick={chatScroll.jumpToLatest}
              >
                <ArrowDown className="size-3.5" aria-hidden />
                <span className="num">{chatScroll.unseenCount}</span> 条新消息
              </button>
            </div>
          ) : null}
        </main>
        <footer className="border-t border-border/70 bg-card px-2 pb-[calc(env(safe-area-inset-bottom)+.5rem)] pt-2">
          {replyTo ? (
            <div className="mb-2 flex min-h-10 items-center gap-2 rounded-[12px] bg-secondary/55 px-3 text-xs">
              <Reply className="size-3.5" />
              <span className="min-w-0 flex-1 truncate">
                引用：
                {allMessages.find((item) => item.id === replyTo)?.body ||
                  "图片消息"}
              </span>
              <button
                type="button"
                aria-label="取消引用"
                className="flex size-11 shrink-0 items-center justify-center"
                onClick={() => setReplyTo(null)}
              >
                <X className="size-4" />
              </button>
            </div>
          ) : null}
          {attachments.length ? (
            <div
              data-message-attachments
              className="mb-2 grid grid-cols-4 gap-2 sm:grid-cols-6"
            >
              {attachments.map((attachment) => (
                <div
                  key={attachment.id}
                  className="relative aspect-square overflow-hidden rounded-[12px] border border-border/65 bg-secondary"
                >
                  <button
                    type="button"
                    className="size-full"
                    aria-label={`预览图片：${attachment.file.name}`}
                    disabled={send.isPending}
                    onClick={() => setPreviewAttachmentId(attachment.id)}
                  >
                    <img
                      src={attachment.localUrl}
                      alt="待发送图片"
                      className="size-full object-cover"
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={`移除图片：${attachment.file.name}`}
                    className="press absolute right-0.5 top-0.5 flex size-11 items-center justify-center rounded-full bg-black/65 text-white shadow-sm"
                    disabled={send.isPending}
                    onClick={() => removeAttachment(attachment.id)}
                  >
                    <X className="size-4" />
                  </button>
                  {attachment.status !== "ready" ? (
                    <span
                      className={`absolute inset-x-1 bottom-1 rounded-full px-1.5 py-0.5 text-center text-[10px] font-semibold text-white ${
                        attachment.status === "failed"
                          ? "bg-destructive/90"
                          : "bg-black/65"
                      }`}
                    >
                      {attachment.status === "failed" ? "上传失败" : "正在上传"}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
          {active.type === "group" && mentionIds.length ? (
            <div className="mb-2 flex flex-wrap gap-1">
              {mentionIds.map((id) => {
                const member = members.data?.find((item) => item.id === id);
                return member ? (
                  <button
                    key={id}
                    type="button"
                    className="rounded-[8px] bg-primary/10 px-2 py-1 text-xs text-primary"
                    onClick={() =>
                      setMentionIds((items) =>
                        items.filter((item) => item !== id),
                      )
                    }
                  >
                    @{member.nickname} ×
                  </button>
                ) : null;
              })}
            </div>
          ) : null}
          {active.type === "group" && mentionOpen ? (
            <div className="mb-2 max-h-44 overflow-y-auto rounded-[14px] border border-border bg-background p-2">
              {members.data
                ?.filter((member) => member.id !== bootstrap.data?.viewer?.id)
                .map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    className="tap-feedback flex min-h-11 w-full items-center gap-2 rounded-[10px] px-2 text-left text-sm"
                    onClick={() => {
                      setMentionIds((items) =>
                        items.includes(member.id)
                          ? items
                          : [...items, member.id],
                      );
                      setDraft((value) => {
                        const next = `${value}${value && !value.endsWith(" ") ? " " : ""}@${member.nickname} `;
                        draftValueRef.current = next;
                        return next;
                      });
                      setMentionOpen(false);
                    }}
                  >
                    <span className="flex size-8 items-center justify-center rounded-[9px] bg-primary/10 text-xs font-bold text-primary">
                      {member.initials}
                    </span>
                    {member.nickname}
                  </button>
                ))}
            </div>
          ) : null}
          {peerTyping ? (
            <p role="status" className="mb-1 px-1 text-[12px] text-muted-foreground">
              对方正在输入…
            </p>
          ) : null}
          {emojiOpen ? (
            <div ref={emojiPanelRef} className="mb-2 rounded-[16px] border border-border/70 bg-card p-2">
              <div className="mb-1 flex items-center gap-1">
                <button
                  type="button"
                  className={cn("min-h-9 rounded-[10px] px-3 text-[13px]", emojiTab === "emoji" ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground")}
                  onClick={() => setEmojiTab("emoji")}
                >
                  表情
                </button>
                <button
                  type="button"
                  className={cn("min-h-9 rounded-[10px] px-3 text-[13px]", emojiTab === "fav" ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground")}
                  onClick={() => setEmojiTab("fav")}
                >
                  收藏
                </button>
                <button
                  type="button"
                  className="ml-auto min-h-9 rounded-[10px] px-3 text-[13px] text-muted-foreground"
                  onClick={() => setEmojiOpen(false)}
                >
                  收起
                </button>
              </div>
              {emojiTab === "emoji" ? (
                <div className="max-h-56 overflow-y-auto">
                  {recentEmoji.length ? (
                    <div className="mb-2">
                      <p className="px-1 text-[11px] text-muted-foreground">最近使用</p>
                      <div className="grid grid-cols-8 gap-1">
                        {recentEmoji.map((emoji) => (
                          <button
                            key={`recent-${emoji}`}
                            type="button"
                            aria-label={`插入表情 ${emoji}`}
                            className="min-h-10 rounded-[10px] text-xl transition hover:bg-primary/10"
                            onClick={() => {
                              draftValueRef.current += emoji;
                              setDraft((value) => value + emoji);
                              rememberEmoji(emoji);
                            }}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {EMOJI_GROUPS.map((group) => (
                    <div key={group.name} className="mb-2">
                      <p className="px-1 text-[11px] text-muted-foreground">{group.name}</p>
                      <div className="grid grid-cols-8 gap-1">
                        {group.emojis.map((emoji) => (
                          <button
                            key={`${group.name}-${emoji}`}
                            type="button"
                            aria-label={`插入表情 ${emoji}`}
                            className="min-h-10 rounded-[10px] text-xl transition hover:bg-primary/10"
                            onClick={() => {
                              draftValueRef.current += emoji;
                              setDraft((value) => value + emoji);
                              rememberEmoji(emoji);
                            }}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto">
                  {stickerFavorites.length ? (
                    stickerFavorites.map((favorite) => (
                      <button
                        key={favorite.mediaId}
                        type="button"
                        aria-label="发送收藏表情"
                        className="press overflow-hidden rounded-[12px] border border-border/60 bg-background"
                        disabled={sendSticker.isPending}
                        onClick={() => sendSticker.mutate(favorite)}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={favorite.url} alt="收藏表情" className="aspect-square w-full object-cover" />
                      </button>
                    ))
                  ) : (
                    <p className="col-span-4 py-6 text-center text-[13px] text-muted-foreground">
                      还没有收藏表情。打开图片消息的操作菜单，选择「添加到表情」。
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : null}
          <div className="flex items-center gap-2">
            <label className="press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground hover:bg-secondary" aria-label="添加图片">
              <ImagePlus className="size-[22px]" strokeWidth={1.8} />
              <input
                ref={attachmentInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={
                  platformRuntime.readOnly || messageRequestBlocksComposer || Boolean(active.closedAt)
                }
                onChange={(event) => {
                  void addAttachments(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = "";
                }}
              />
            </label>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="表情面板"
              aria-expanded={emojiOpen}
              data-emoji-toggle
              className="shrink-0 rounded-full"
              onClick={() => setEmojiOpen((open) => !open)}
            >
              <Smile className="size-[22px]" strokeWidth={1.8} />
            </Button>
            {active.type === "group" ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="@群成员"
                className="shrink-0 rounded-full"
                onClick={() => setMentionOpen((open) => !open)}
              >
                <AtSign className="size-4" />
              </Button>
            ) : null}
            <Input
              value={draft}
              onChange={(event) => {
                draftValueRef.current = event.target.value;
                markChatActivity();
                setDraft(event.target.value);
              }}
              disabled={
                platformRuntime.readOnly || messageRequestBlocksComposer || Boolean(active.closedAt)
              }
              placeholder={
                platformRuntime.readOnly
                  ? "只读模式下暂时不能发送消息"
                  : active.closedAt
                    ? "圈子已关闭"
                  : messageRequestBlocksComposer
                  ? active.requestDirection === "incoming"
                    ? "接受请求后可以回复"
                    : "等待对方接受消息请求"
                  : active.type === "dm"
                    ? "输入私信"
                    : "输入群聊消息"
              }
              className="h-11 rounded-[22px] border-border bg-background px-4 text-[15px]"
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !platformRuntime.readOnly &&
                  !send.isPending &&
                  (draft.trim() || attachments.length)
                ) {
                  event.preventDefault();
                  send.mutate(undefined);
                }
              }}
            />
            <Button
              type="button"
              size="icon"
              aria-label="发送"
              className="press size-11 shrink-0 rounded-full transition-[transform,opacity] disabled:opacity-40"
              disabled={
                platformRuntime.readOnly ||
                Boolean(active.closedAt) ||
                messageRequestBlocksComposer ||
                send.isPending ||
                (!draft.trim() && !attachments.length)
              }
              title={
                platformRuntime.readOnly
                  ? platformRuntime.writeDisabledReason
                  : undefined
              }
              onClick={() => send.mutate(undefined)}
            >
              <Send className="size-[18px]" />
            </Button>
          </div>
          {notice ? (
            <p role="status" className="mt-2 text-xs text-destructive">
              {notice}
            </p>
          ) : null}
        </footer>
        <MockDialog
          open={Boolean(previewAttachmentId)}
          title="预览待发送图片"
          actions={null}
          onClose={() => setPreviewAttachmentId("")}
        >
          {attachments.find((item) => item.id === previewAttachmentId) ? (
            <img
              src={attachments.find((item) => item.id === previewAttachmentId)?.localUrl}
              alt="待发送图片预览"
              className="max-h-[62vh] w-full rounded-[14px] object-contain"
            />
          ) : null}
        </MockDialog>
        {conversationInfoSheet}
        {messageSearchSheet}
        {sharedMediaSheet}
        {messageActionSheet}
        {reportFlow}
        {blockConfirmDialog}
        <MockDialog
          open={Boolean(workflowConfirmAction)}
          variant="confirm"
          title={workflowConfirmAction?.label ?? "确认操作"}
          description={workflowConfirmAction?.description}
          onClose={() => setWorkflowConfirmAction(null)}
          actions={workflowConfirmAction ? (
            <>
              <Button
                variant="outline"
                onClick={() => setWorkflowConfirmAction(null)}
              >
                取消
              </Button>
              <Button
                disabled={workflowAction.isPending}
                onClick={() => workflowAction.mutate(workflowConfirmAction)}
              >
                确认
              </Button>
            </>
          ) : null}
        />
      </div>
    );

  return (
    <MessageCenterView
      navigation={
        <ServerMessageCenterNavigation
          section={section}
          chatFilter={chatFilter}
          notificationFilter={notificationFilter}
          onSectionChange={selectSection}
          onChatFilterChange={setChatFilter}
          onNotificationFilterChange={setNotificationFilter}
        />
      }
      feedback={
        notice ? <p className="text-sm text-destructive">{notice}</p> : null
      }
      overlays={(
        <>
          {conversationInfoSheet}
          {contactRemarkSheet}
          {notificationDetailSheet}
          {reportFlow}
          {blockConfirmDialog}
        </>
      )}
    >
      <MessageSectionPanel
        section="chat"
        activeSection={section}
        visited={visitedSections.chat}
      >
        <section className="grid gap-2">
          {conversations.isLoading ? (
            <MessageListSkeleton />
          ) : filteredConversations.length ? (
            <div className="-mx-1 overflow-hidden rounded-[18px] bg-card">
            {filteredConversations.map((item, index) => {
              const view = createConversationViewModel({
                id: item.id,
                type: item.type,
                targetId: item.peerId,
                title: item.title,
                initials: item.initials,
                avatarMediaId: item.avatarMediaId,
                latestMessage: messageSummary(item.latestMessage),
                latestAt: formatRelativeTime(item.latestMessage?.createdAt),
                unread: item.unread,
                pinned: item.pinned,
                muted: item.muted,
                sourceLabel: item.type === "dm" ? "私聊" : "群聊",
                activeWorkflowId: item.activeWorkflowId,
              });
              return (
                <ConversationRow
                  key={item.id}
                  conversation={view}
                  divided={index > 0}
                  avatar={item.type === "group" ? (
                    <CircleAvatar
                      name={item.title}
                      avatarUrl={item.avatarUrl}
                      avatarMediaId={item.avatarMediaId}
                      className="size-12 rounded-[14px]"
                    />
                  ) : (
                    <RemoteAvatar url={item.avatarUrl} initials={item.initials} name={item.title} className="size-12 text-[16px]" />
                  )}
                  identityMark={item.type === "dm" ? <IdentityMark status={item.campusAccessStatus} identity={item.identityMark} compact /> : null}
                  badges={item.requestStatus === "pending" ? (
                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 rounded-[6px] border-0 px-2 py-0.5 text-[11px] font-bold",
                        item.requestDirection === "incoming" ? "bg-sun-soft text-accent-foreground" : "bg-secondary text-secondary-foreground",
                      )}
                    >
                      {item.requestDirection === "incoming"
                        ? "消息请求"
                        : "等待接受"}
                    </Badge>
                  ) : undefined}
                  onOpen={() => {
                    const accountQuery = item.actingAccountId
                      ? `&account=${encodeURIComponent(item.actingAccountId)}`
                      : "";
                    router.push(
                      item.activeWorkflowId
                        ? `/messages?mode=chat&conversation=${encodeURIComponent(item.id)}${accountQuery}&workflow=${encodeURIComponent(item.activeWorkflowId)}`
                        : `/messages?mode=chat&conversation=${encodeURIComponent(item.id)}${accountQuery}`,
                    );
                  }}
                  onMore={() => setConversationMenuId(item.id)}
                />
              );
            })}
            </div>
          ) : (
            <div className="theme-card rounded-[22px] p-6 text-center">
              <MessageCircle className="mx-auto size-8 text-muted-foreground" />
              <p className="mt-3 font-semibold">
                {selectedInboxAccountId ? "这个账号还没有会话" : "还没有会话"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {selectedInboxAccountId
                  ? "收到的新私信会显示在这里。"
                  : "从同学主页或功能圈发起私信。"}
              </p>
            </div>
          )}
        </section>
      </MessageSectionPanel>
      <MessageSectionPanel
        section="contacts"
        activeSection={section}
        visited={visitedSections.contacts}
      >
        <ContactDirectory
          items={contacts.data ?? []}
          loading={contacts.isLoading}
          error={
            contacts.error instanceof ApiClientError
              ? contacts.error.message
              : contacts.error
                ? "联系人加载失败，请稍后重试。"
                : ""
          }
          pendingId={contactPendingId}
          onRetry={() => void contacts.refetch()}
          onOpen={(item) => openContactConversation.mutate(item)}
          onTogglePin={(item) => {
            updateContactPreference.mutate({
              userId: item.userId,
              pinned: !item.pinned,
            });
            setNotice(item.pinned ? "已取消置顶联系人。" : "已置顶联系人。");
          }}
          onEditRemark={(item) => {
            setContactRemarkTarget(item);
            setContactRemarkDraft(item.remarkName);
          }}
        />
      </MessageSectionPanel>
      <MessageSectionPanel
        section="notifications"
        activeSection={section}
        visited={visitedSections.notifications}
      >
        <section className="grid gap-2">
          <div className="flex min-h-10 items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {unreadNotifications
                ? `${unreadNotifications} 条未读`
                : "没有未读通知"}
            </p>
            <Button
              type="button"
              variant={unreadNotifications ? "secondary" : "ghost"}
              size="sm"
              className={cn(
                "min-h-10 rounded-[10px] px-3 font-semibold",
                unreadNotifications && "bg-primary/12 text-primary hover:bg-primary/18",
              )}
              disabled={!unreadNotifications || markNotificationsRead.isPending}
              onClick={() => markNotificationsRead.mutate({ all: true })}
            >
              {markNotificationsRead.isPending ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <CheckCheck className="size-4" />
              )}
              {markNotificationsRead.isPending
                ? "正在标记"
                : unreadNotifications
                  ? "全部标为已读"
                  : "已全部读完"}
            </Button>
          </div>
          {notifications.isLoading ? (
            <MessageListSkeleton />
          ) : filteredNotificationItems.length ? (
            <div className="overflow-hidden rounded-[20px] bg-card shadow-[var(--card-shadow)]">
            {filteredNotificationItems.map((item, index) => (
              <MessageNotificationItem
                key={item.id}
                notificationId={item.id}
                read={Boolean(item.readAt)}
                divided={index > 0}
                avatar={
                  item.actor ? (
                    <RemoteAvatar
                      url={item.actor.avatarUrl}
                      initials={item.actor.initials}
                      name={item.actor.nickname}
                      className="size-11"
                    />
                  ) : (
                    <span className="flex size-11 items-center justify-center rounded-[14px] bg-primary/10 text-primary">
                      <Bell className="size-5" />
                    </span>
                  )
                }
                actorLabel={item.actor?.nickname ?? "系统通知"}
                actorHref={item.actor ? `/profile/${item.actor.id}` : undefined}
                identityMark={item.actor ? <IdentityMark status={item.actor.campusAccessStatus} identity={item.actor.identityMark} compact /> : null}
                categoryLabel={item.actor ? undefined : notificationCategoryLabel(item.category)}
                actionLabel={item.interaction?.actionText ?? (item.actor ? item.title : undefined)}
                title={item.actor ? undefined : item.title}
                content={item.interaction ? item.interaction.previewText : item.body}
                timeLabel={formatRelativeTime(item.createdAt)}
                targetLabel={item.interaction ? undefined : item.target?.label}
                actions={
                  item.coauthorInvitation?.status === "pending" ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-11 rounded-[10px]"
                        disabled={updateCoauthorInvitation.isPending}
                        onClick={() =>
                          updateCoauthorInvitation.mutate({
                            notificationId: item.id,
                            postId: item.coauthorInvitation!.postId,
                            accountId: item.coauthorInvitation!.accountId,
                            action: "accept",
                          })
                        }
                      >
                        接受邀请
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 rounded-[10px]"
                        disabled={updateCoauthorInvitation.isPending}
                        onClick={() =>
                          updateCoauthorInvitation.mutate({
                            notificationId: item.id,
                            postId: item.coauthorInvitation!.postId,
                            accountId: item.coauthorInvitation!.accountId,
                            action: "decline",
                          })
                        }
                      >
                        暂不加入
                      </Button>
                    </>
                  ) : item.coauthorInvitation?.status === "accepted" ? (
                    <span className="text-xs font-medium text-primary">已加入共同创作</span>
                  ) : item.eventKey.startsWith("follow:") && item.actor ? (
                    <RelationshipButton
                      userId={item.actor.id}
                      initialFollowing={item.actor.following}
                      followsYou={item.actor.followsYou}
                      compact
                    />
                  ) : normalizeNotificationFilter(item.category) ===
                      "interactions" &&
                    item.category === "comments" &&
                    item.target ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="min-h-11 rounded-full"
                      onClick={() => {
                        if (!item.readAt)
                          markNotificationsRead.mutate({ id: item.id });
                        router.push(item.target!.href);
                      }}
                    >
                      <Reply className="size-4" />
                      回复
                    </Button>
                  ) : null
                }
                onOpen={() => {
                  if (!item.readAt)
                    markNotificationsRead.mutate({ id: item.id });
                  if (item.target) router.push(item.target.href);
                  else setSelectedNotification(item);
                }}
              />
            ))}
            </div>
          ) : (
            <div className="theme-card rounded-[22px] p-6 text-center">
              <Bell className="mx-auto size-8 text-muted-foreground" />
              <p className="mt-3 font-semibold">暂时没有通知</p>
              <p className="mt-1 text-sm text-muted-foreground">
                互动、评论和徽章进度会出现在这里。
              </p>
            </div>
          )}
          {notifications.hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 rounded-[12px]"
              disabled={notifications.isFetchingNextPage}
              onClick={() => void notifications.fetchNextPage()}
            >
              {notifications.isFetchingNextPage ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : null}
              加载更多通知
            </Button>
          ) : null}
        </section>
      </MessageSectionPanel>
    </MessageCenterView>
  );
}
