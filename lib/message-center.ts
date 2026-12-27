export type MessageCenterSection = "chat" | "contacts" | "notifications";
export type MessageChatFilter = "all" | "dm" | "group" | "archived";
export type MessageNotificationFilter =
  | "all"
  | "interactions"
  | "announcements"
  | "system";

export type MessageCenterUnreadCounts = {
  total: number;
  chat: number;
  notifications: number;
  dm: number;
  group: number;
  notificationByCategory: Record<
    Exclude<MessageNotificationFilter, "all">,
    number
  >;
};

export type UnreadSummary = MessageCenterUnreadCounts;

export type MessageCenterViewModel = {
  section: MessageCenterSection;
  chatFilter: MessageChatFilter;
  notificationFilter: MessageNotificationFilter;
  counts: MessageCenterUnreadCounts;
};

export type MessageCenterCommands = {
  selectSection: (section: MessageCenterSection) => void;
  selectChatFilter: (filter: MessageChatFilter) => void;
  selectNotificationFilter: (filter: MessageNotificationFilter) => void;
  markAllRead: () => void;
};

export type MessageKind = "text" | "image" | "quote" | "system" | "task" | "content";
export type DeliveryStatus = "sending" | "sent" | "failed";

export type MessageTaskCardViewModel = {
  taskId: string;
  workflowId?: string;
  taskType: "market" | "errand" | "skills" | "buddy" | "lost";
  title: string;
  status: string;
  stage?: string;
  visiblePhase?: "waiting" | "collaborating" | "finished";
  nextStep?: string;
  place?: string;
  dueAt?: string | null;
  href: string;
};

/** 站内内容分享卡片（抖音式：所有内容可分享到聊天） */
export type MessageContentCardViewModel = {
  contentId: string;
  contentType: "post" | "market" | "errand" | "buddy" | "skills" | "lost" | "treehole" | "topic";
  title: string;
  summary: string;
  authorName: string;
  coverTone: "teal" | "blue" | "gold" | "coral" | "mint";
  href: string;
};

/** 消息内嵌图片（聊天图片气泡）。后端 listMessages 返回 mediaAssets 行，
 *  此处只暴露渲染气泡所需的最小字段：url 取 publicUrl，type 取 mimeType。 */
export type MessageMediaRef = {
  id: string;
  url: string | null;
  type: string;
  width?: number | null;
  height?: number | null;
};

export type MessageViewModel = {
  id: string;
  kind: MessageKind;
  body: string;
  senderId: string;
  senderName: string;
  senderInitials: string;
  senderAvatarMediaId: string | null;
  senderAvatarUrl: string | null;
  senderIdentityStatus: string | null;
  senderRoleLabel: string;
  createdAt: string;
  mine: boolean;
  replyToMessageId: string | null;
  mediaIds: string[];
  media?: MessageMediaRef[];
  task: MessageTaskCardViewModel | null;
  contentCard: MessageContentCardViewModel | null;
  status: DeliveryStatus;
};

export type ConversationViewModel = {
  id: string;
  type: "dm" | "group";
  targetId: string | null;
  title: string;
  secondaryTitle: string;
  initials: string;
  avatarMediaId: string | null;
  latestMessage: string;
  latestAt: string;
  unread: number;
  pinned: boolean;
  muted: boolean;
  sourceLabel: string;
  meta: string;
  activeWorkflowId: string | null;
};

export function createConversationViewModel(
  input: Partial<ConversationViewModel> &
    Pick<ConversationViewModel, "id" | "type" | "title">,
): ConversationViewModel {
  return {
    id: input.id,
    type: input.type,
    targetId: input.targetId ?? null,
    title: input.title,
    secondaryTitle: input.secondaryTitle ?? "",
    initials: input.initials || input.title.slice(0, 1) || "聊",
    avatarMediaId: input.avatarMediaId ?? null,
    latestMessage: input.latestMessage || "还没有消息",
    latestAt: input.latestAt ?? "",
    unread: Math.max(0, input.unread ?? 0),
    pinned: Boolean(input.pinned),
    muted: Boolean(input.muted),
    sourceLabel: input.sourceLabel ?? (input.type === "dm" ? "私聊" : "群聊"),
    meta: input.meta ?? "",
    activeWorkflowId: input.activeWorkflowId ?? null,
  };
}

export function createMessageViewModel(
  input: Partial<MessageViewModel> &
    Pick<MessageViewModel, "id" | "body" | "senderId" | "createdAt">,
): MessageViewModel {
  const mediaIds = input.mediaIds ?? [];
  const task = input.task ?? null;
  const contentCard = input.contentCard ?? null;
  const kind = input.kind ?? (contentCard ? "content" : task ? "task" : mediaIds.length ? "image" : input.replyToMessageId ? "quote" : "text");
  return {
    id: input.id,
    kind,
    body: input.body,
    senderId: input.senderId,
    senderName: input.senderName ?? "同学",
    senderInitials: input.senderInitials ?? "同",
    senderAvatarMediaId: input.senderAvatarMediaId ?? null,
    senderAvatarUrl: input.senderAvatarUrl ?? null,
    senderIdentityStatus: input.senderIdentityStatus ?? null,
    senderRoleLabel: input.senderRoleLabel ?? "",
    createdAt: input.createdAt,
    mine: Boolean(input.mine),
    replyToMessageId: input.replyToMessageId ?? null,
    mediaIds,
    media: input.media ?? undefined,
    task,
    contentCard,
    status: input.status ?? "sent",
  };
}

export function normalizeNotificationFilter(
  category: string,
): Exclude<MessageNotificationFilter, "all"> {
  if (category === "announcements") return "announcements";
  if (
    category === "likes" ||
    category === "comments" ||
    category === "follows" ||
    category === "social"
  )
    return "interactions";
  return "system";
}
