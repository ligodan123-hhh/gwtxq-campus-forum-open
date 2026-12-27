import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { enqueueAutomatedReviewCase } from "@/lib/server/automated-moderation";
import { contentRiskUserMessage } from "@/lib/content-risk";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import {
  requireCampusMember,
  requireCommunityMutation,
} from "@/lib/server/auth/session";
import {
  decodeMessageCursor,
  listMessages,
  requireConversationMember,
} from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import {
  conversationMembers,
  conversationAccountMembers,
  conversations,
  mediaAssets,
  messageMedia,
  messageMentions,
  messages,
  notifications,
} from "@/lib/server/db/schema";
import { assertUsersNotBlocked } from "@/lib/server/messaging-permissions";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { notifyUserPush, notifyUsersPush } from "@/lib/server/push/sender";
import { resolveActingAccount } from "@/lib/server/community-accounts";
import { assertAccountsNotBlocked } from "@/lib/server/account-conversations";

const contentCardSchema = z.object({
  contentId: z.string().trim().min(1).max(160),
  contentType: z.enum([
    "post",
    "market",
    "errand",
    "buddy",
    "skills",
    "lost",
    "treehole",
    "topic",
  ]),
  title: z.string().trim().min(1).max(240),
  summary: z.string().trim().max(600),
  authorName: z.string().trim().min(1).max(100),
  coverTone: z.enum(["teal", "blue", "gold", "coral", "mint"]),
  href: z
    .string()
    .trim()
    .max(320)
    .refine((value) => value.startsWith("/posts/"), "内容链接无效。"),
});

const schema = z
  .object({
    body: z.string().trim().max(5_000).default(""),
    mediaIds: z.array(z.string().uuid()).max(9).default([]),
    replyToMessageId: z.string().uuid().nullable().optional(),
    mentions: z.array(z.string().uuid()).max(20).default([]),
    idempotencyKey: z.string().trim().max(160).nullable().optional(),
    actingAccountId: z.string().uuid().nullable().optional(),
    contentCard: contentCardSchema.optional(),
  })
  .refine(
    (value) =>
      value.body.length > 0 ||
      value.mediaIds.length > 0 ||
      Boolean(value.contentCard),
    "消息不能为空。",
  );

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id } = await params;
    await requireConversationMember(id, viewer.user.id);
    const url = new URL(request.url);
    if (url.searchParams.has("before") && url.searchParams.has("after")) throw new ApiError(400, "invalid_cursor", "请选择一个翻页方向。");
    const before = decodeMessageCursor(url.searchParams.get("before"), id);
    const after = decodeMessageCursor(url.searchParams.get("after"), id);
    const limit = z.coerce.number().int().positive().parse(url.searchParams.get("limit") ?? 40);
    return listMessages(id, { before, after, limit, viewerId: viewer.user.id });
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("message.send");
    const { id } = await params;
    await enforceRateLimit({
      key: `message-send:${viewer.user.id}:${id}`,
      limit: 60,
      windowMs: 60_000,
      message: "发送消息过于频繁，请稍后再试。",
    });
    const input = schema.parse(await request.json());
    let { conversation } = await requireConversationMember(
      id,
      viewer.user.id,
    );
    if (conversation.type === "group" && conversation.closedAt)
      throw new ApiError(409, "conversation_closed", "该圈子已关闭，群聊仅保留历史消息。");
    if (conversation.type === "dm" && input.mentions.length)
      throw new ApiError(400, "dm_capability", "私聊不支持 @。");
    const db = getDatabase();
    const accountMembers = await db
      .select({ accountId: conversationAccountMembers.accountId })
      .from(conversationAccountMembers)
      .where(eq(conversationAccountMembers.conversationId, id));
    const isAccountConversation = accountMembers.length > 0;
    let senderAccountId: string | null = null;
    let senderAccountActorId: string | null = null;
    if (isAccountConversation) {
      const actor = await resolveActingAccount({
        viewerId: viewer.user.id,
        actingAccountId: input.actingAccountId,
        capability: "manage_inbox",
      });
      if (!accountMembers.some((item) => item.accountId === actor.id))
        throw new ApiError(
          403,
          "acting_account_not_in_conversation",
          "当前账号不是该会话的参与方。",
        );
      for (const member of accountMembers) {
        if (member.accountId !== actor.id)
          await assertAccountsNotBlocked(actor.id, member.accountId);
      }
      senderAccountId = actor.id;
      senderAccountActorId = actor.id;
    }
    let peerId: string | null = null;
    if (conversation.type === "dm" && !isAccountConversation) {
      const members = await db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(eq(conversationMembers.conversationId, id));
      peerId = members.find(
        (item) => item.userId !== viewer.user.id,
      )?.userId ?? null;
      if (!peerId)
        throw new ApiError(
          409,
          "invalid_conversation",
          "私信参与者数据不完整。",
        );
      await assertUsersNotBlocked(viewer.user.id, peerId);
    }
    if (input.mediaIds.length) {
      const owned = await db
        .select({ id: mediaAssets.id })
        .from(mediaAssets)
        .where(
          and(
            inArray(mediaAssets.id, input.mediaIds),
            eq(mediaAssets.ownerId, viewer.user.id),
            eq(mediaAssets.status, "ready"),
          ),
        );
      if (owned.length !== input.mediaIds.length)
        throw new ApiError(
          403,
          "invalid_media",
          "图片不存在或不属于当前账号。",
        );
    }
    if (input.replyToMessageId) {
      const [reply] = await db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.id, input.replyToMessageId),
            eq(messages.conversationId, id),
          ),
        )
        .limit(1);
      if (!reply) throw new ApiError(400, "invalid_reply", "引用消息不存在。");
    }
    const mentionIds = [
      ...new Set(input.mentions.filter((userId) => userId !== viewer.user.id)),
    ];
    if (conversation.type === "group" && mentionIds.length) {
      const members = await db
        .select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, id),
            inArray(conversationMembers.userId, mentionIds),
          ),
        );
      if (members.length !== mentionIds.length)
        throw new ApiError(400, "invalid_mentions", "只能 @ 当前群聊成员。");
    }
    // C1: 私信/群聊是诈骗导流的高发入口。高风险内容（黑产/违法服务）直接拦下，
    // 中风险只入后台队列、不改投递可见性（避免正常「加微信」沟通被阻断）。
    const messageRiskText = [input.body, input.contentCard?.title]
      .filter(Boolean)
      .join("\n");
    const messageRisk = messageRiskText.trim()
      ? await evaluateContentRiskWithActiveRules(
          { scope: "message", body: messageRiskText },
          { authorId: viewer.user.id, targetType: "message" },
        )
      : null;
    if (messageRisk?.riskLevel === "HIGH") {
      throw new ApiError(422, "content_blocked", contentRiskUserMessage("message"));
    }
    let isNewMessage = false;
    const [message] = await db.transaction(async (tx) => {
      // The pending allowance and insert must share one lock: separate count
      // queries let concurrent first messages all observe an empty conversation.
      const [currentConversation] = await tx.select().from(conversations)
        .where(eq(conversations.id, id)).for("update");
      if (!currentConversation) throw new ApiError(404, "not_found", "会话不存在。");
      conversation = currentConversation;
      if (conversation.type === "group" && conversation.closedAt)
        throw new ApiError(409, "conversation_closed", "该圈子已关闭，群聊仅保留历史消息。");
      if (conversation.type === "dm" && conversation.requestStatus === "rejected")
        throw new ApiError(403, "message_request_rejected", "对方已拒绝这次消息请求，当前无法继续发送。");
      if (conversation.requestStatus === "pending") {
        const requestedBySender = isAccountConversation && conversation.requestedByAccountId
          ? conversation.requestedByAccountId === senderAccountActorId
          : conversation.requestedById === viewer.user.id;
        if (!requestedBySender)
          throw new ApiError(403, "message_request_accept_required", "请先接受这次消息请求，再回复对方。");
        const senderCondition = senderAccountActorId
          ? eq(messages.senderAccountId, senderAccountActorId)
          : eq(messages.senderId, viewer.user.id);
        const [existingRetry] = input.idempotencyKey
          ? await tx.select({ id: messages.id }).from(messages).where(and(
              eq(messages.conversationId, id), senderCondition,
              eq(messages.idempotencyKey, input.idempotencyKey),
            )).limit(1)
          : [];
        if (!existingRetry && await tx.$count(messages, and(
          eq(messages.conversationId, id), senderCondition, isNull(messages.deletedAt),
        )) >= 1)
          throw new ApiError(429, "message_request_pending", "消息请求已发送，等待对方接受后可以继续交流。");
      }
      const created = await tx
        .insert(messages)
        .values({
          conversationId: id,
          senderId: viewer.user.id,
          senderAccountId,
          kind: input.contentCard
            ? "content"
            : input.replyToMessageId
              ? "quote"
              : input.mediaIds.length
                ? "image"
                : "text",
          body: input.body || input.contentCard?.title || "",
          metadata: input.contentCard ? { contentCard: input.contentCard } : {},
          replyToMessageId: input.replyToMessageId ?? null,
          idempotencyKey: input.idempotencyKey ?? null,
        })
        .onConflictDoNothing()
        .returning();
      const actual =
        created[0] ??
        (input.idempotencyKey
          ? (
              await tx
                .select()
                .from(messages)
                .where(
                  and(
                    eq(messages.senderId, viewer.user.id),
                    eq(messages.idempotencyKey, input.idempotencyKey),
                  ),
                )
                .limit(1)
            )[0]
          : undefined);
      if (!actual) throw new ApiError(409, "message_conflict", "消息已发送。");
      isNewMessage = Boolean(created[0]);
      if (created[0] && input.mediaIds.length)
        await tx
          .insert(messageMedia)
          .values(
            input.mediaIds.map((mediaId, position) => ({
              messageId: actual.id,
              mediaId,
              position,
            })),
          );
      if (created[0] && mentionIds.length) {
        await tx
          .insert(messageMentions)
          .values(
            mentionIds.map((userId) => ({ messageId: actual.id, userId })),
          );
        await tx
          .insert(notifications)
          .values(
            mentionIds.map((recipientId) => ({
              recipientId,
              actorId: viewer.user.id,
              category: "mentions",
              eventKey: `mention:${actual.id}:${recipientId}`,
              entityType: "conversation",
              entityId: id,
              title: `${viewer.profile.nickname}在群聊中提到了你`,
              body: input.body || "[图片]",
            })),
          )
          .onConflictDoNothing();
      }
      if (
        created[0] &&
        conversation.type === "dm" &&
        conversation.requestStatus === "pending" &&
        peerId
      ) {
        await tx
          .insert(notifications)
          .values({
            recipientId: peerId,
            actorId: viewer.user.id,
            category: "system",
            eventKey: `message-request:${id}`,
            entityType: "conversation",
            entityId: id,
            // The conversation row already owns the actionable unread state.
            // Preserve notification history without counting the request twice.
            readAt: new Date(),
            title: `${viewer.profile.nickname}向你发送了消息请求`,
            body: input.body || "[图片]",
          })
          .onConflictDoNothing();
      }
      if (
        created[0] &&
        isAccountConversation &&
        conversation.requestStatus === "pending"
      ) {
        const recipients = await tx
          .select({ userId: conversationMembers.userId })
          .from(conversationMembers)
          .where(eq(conversationMembers.conversationId, id));
        const recipientIds = recipients
          .map((item) => item.userId)
          .filter((userId) => userId !== viewer.user.id);
        if (recipientIds.length)
          await tx
            .insert(notifications)
            .values(
              recipientIds.map((recipientId) => ({
                recipientId,
                actorId: viewer.user.id,
                category: "system",
                eventKey: `account-message-request:${id}:${recipientId}`,
                entityType: "conversation",
                entityId: id,
                readAt: new Date(),
                title: "收到一条账号消息请求",
                body: input.body || input.contentCard?.title || "[图片]",
              })),
            )
            .onConflictDoNothing();
      }
      await tx
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(eq(conversations.id, id));
      await tx
        .update(conversationMembers)
        .set({ archivedAt: null })
        .where(eq(conversationMembers.conversationId, id));
      await tx
        .update(conversationMembers)
        .set({ lastReadMessageId: actual.id })
        .where(
          and(
            eq(conversationMembers.conversationId, id),
            eq(conversationMembers.userId, viewer.user.id),
          ),
        );
      return [actual];
    });
    if (messageRisk?.riskLevel === "MEDIUM" && message?.id) {
      await db.transaction(async (tx) => {
        await enqueueAutomatedReviewCase(tx, {
          targetType: "message",
          targetId: message.id,
          ownerId: viewer.user.id,
          title: `私信：${messageRiskText.slice(0, 80)}`,
          risk: messageRisk,
        });
      });
    }
    // Push side effects run after the transaction commits and never block the
    // response. DM -> the other participant; group @mentions -> each mentioned
    // user. Both are gated on a brand-new message (not an idempotency replay).
    const pushBody = input.body || input.contentCard?.title || "[图片]";
    const candidatePushRecipients = isNewMessage ? [...new Set([...(conversation.type === "dm" && peerId ? [peerId] : []), ...mentionIds])] : [];
    let eligiblePushRecipients = new Set<string>();
    if (candidatePushRecipients.length) {
      try {
        const members = await db.select({ userId: conversationMembers.userId }).from(conversationMembers).where(and(
          eq(conversationMembers.conversationId, id), inArray(conversationMembers.userId, candidatePushRecipients),
          eq(conversationMembers.muted, false), isNull(conversationMembers.archivedAt),
        ));
        eligiblePushRecipients = new Set(members.map(member => member.userId));
      } catch {
        console.warn("[push] recipient lookup unavailable");
      }
    }
    if (isNewMessage && conversation.type === "dm" && peerId && eligiblePushRecipients.has(peerId)) {
      notifyUserPush(peerId, {
        title: `${viewer.profile.nickname} 发来新消息`,
        body: pushBody,
        category: "dm",
        data: { screen: "conversation", conversationId: id },
      });
    }
    const pushMentions = mentionIds.filter(userId => eligiblePushRecipients.has(userId));
    if (isNewMessage && pushMentions.length) {
      notifyUsersPush(pushMentions, {
        title: `${viewer.profile.nickname} 在群聊中提到了你`,
        body: pushBody,
        category: "mention",
        data: { screen: "conversation", conversationId: id },
      });
    }
    return message;
  });
}
