import { normalizeNotificationFilter } from "../../../lib/message-center";
import type { ConversationRequestAck, ConversationSettingsAck, ConversationSettingsInput, ConversationViewModel, UnreadSummary } from "../api/types";
import type { NotificationActorViewModel, ServerNotificationActor } from "../api/types";

export function messageNotificationCategory(category: string) {
  // Already-normalized API rows use the same plural keys as the shared model.
  return category === "interactions" ? "interactions" : normalizeNotificationFilter(category);
}

export function messageNotificationActor(actor: ServerNotificationActor | null | undefined): NotificationActorViewModel | null {
  if (!actor) return null;
  const name = actor.nickname?.trim() || "同学";
  const verified = actor.identityMark?.status === "verified";
  const identityStatus = verified ? "approved" : "unverified";
  return {
    id: actor.id,
    name,
    initials: actor.initials || name.slice(0, 2),
    profileHref: `/profile/${actor.id}`,
    avatarUrl: actor.avatarUrl ?? null,
    anonymous: false,
    identityStatus,
    verified,
    limited: !verified,
    following: Boolean(actor.following),
    followsYou: Boolean(actor.followsYou),
    subjectType: actor.identityMark?.subjectType ?? "user",
    identityMark: actor.identityMark ?? null,
  };
}

export function confirmConversationSettings(input: ConversationSettingsInput, value: unknown): ConversationSettingsAck {
  const ack = value as Partial<ConversationSettingsAck> | null;
  if (!ack || ack.conversationId !== input.conversationId ||
    typeof ack.pinned !== "boolean" || typeof ack.muted !== "boolean" ||
    !(ack.archivedAt === null || (typeof ack.archivedAt === "string" && Number.isFinite(Date.parse(ack.archivedAt)))) ||
    (input.pinned !== undefined && ack.pinned !== input.pinned) ||
    (input.muted !== undefined && ack.muted !== input.muted) ||
    (input.archived !== undefined && Boolean(ack.archivedAt) !== input.archived)) {
    throw new Error("服务端未确认会话设置，请刷新后重试。");
  }
  return ack as ConversationSettingsAck;
}

export function confirmConversationRequest(id: string, action: "accept" | "reject", value: unknown): ConversationRequestAck {
  const ack = value as Partial<ConversationRequestAck> | null;
  if (!ack || ack.id !== id || ack.requestStatus !== (action === "accept" ? "accepted" : "rejected")) {
    throw new Error("服务端未确认消息请求状态，请刷新后重试。");
  }
  return ack as ConversationRequestAck;
}

export function conversationUnreadCleared(summary: UnreadSummary | undefined, conversation: ConversationViewModel | undefined) {
  if (!summary || !conversation) return summary;
  const kind = conversation.type === "group" ? "group" : "dm";
  const count = Math.min(Math.max(0, conversation.unread), summary[kind], summary.chat);
  return { ...summary, total: Math.max(0, summary.total - count), chat: Math.max(0, summary.chat - count), [kind]: Math.max(0, summary[kind] - count) };
}

export function privateMessageAccessDenied(error: unknown) {
  const status = (error as { status?: number } | null)?.status;
  return status === 401 || status === 403 || status === 404;
}

export function conversationAccessBlocked(previous: boolean, query: { error?: unknown; isSuccess: boolean; isFetchedAfterMount?: boolean; data?: { pages: unknown[] } }) {
  if (privateMessageAccessDenied(query.error)) return true;
  if (query.isSuccess && query.isFetchedAfterMount && query.data?.pages.length) return false;
  return previous;
}

export function confirmConversationRead(value: unknown): { read: boolean } {
  if (typeof (value as { read?: unknown } | null)?.read !== "boolean") throw new Error("服务端未确认消息已读状态，请刷新后重试。");
  return value as { read: boolean };
}
