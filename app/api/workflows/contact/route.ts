import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { conversations, follows, messages, posts } from "@/lib/server/db/schema";
import { findPost } from "@/lib/server/data/posts";
import { directConversationPairKey, ensureDirectConversationInTransaction } from "@/lib/server/direct-conversation-service";
import { assertCanStartDirectMessage } from "@/lib/server/messaging-permissions";
import { assertWorkflowPostVisible } from "@/lib/server/workflow-service";

const schema = z.object({ postId: z.string().uuid() });

function fixedMessage(post: typeof posts.$inferSelect) {
  if (post.type === "market") return `你好，我对「${post.title}」感兴趣，请问还在吗？如果方便，我们可以约校内公共区域当面沟通。`;
  if (post.type === "skills") return `你好，我想咨询「${post.title}」的可预约时间和方式。`;
  if (post.type === "lost") {
    return post.featureData.kind === "found"
      ? `你好，我可能是「${post.title}」的失主，想核对一下物品特征。`
      : `你好，我可能有「${post.title}」的线索，想和你确认一下。`;
  }
  throw new ApiError(400, "unsupported_contact", "该内容不支持固定咨询消息。" );
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("conversation.create");
    const { postId } = schema.parse(await request.json());
    const db = getDatabase();
    if (!(await findPost(postId, viewer.user.id))) {
      throw new ApiError(404, "not_found", "内容不存在或不可见。");
    }
    const [source] = await db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, postId)).limit(1);
    if (!source) throw new ApiError(404, "not_found", "内容不存在或不可见。");
    if (source.authorId === viewer.user.id) throw new ApiError(400, "own_post", "不能咨询自己发布的内容。");
    await assertCanStartDirectMessage(viewer.user.id, source.authorId);

    return db.transaction(async (tx) => {
      await tx.execute(sql`select id from posts where id = ${postId} for update`);
      const [post] = await tx.select().from(posts).where(eq(posts.id, postId)).limit(1);
      if (!post || post.authorId !== source.authorId) {
        throw new ApiError(404, "not_found", "内容不存在或不可见。");
      }
      await assertWorkflowPostVisible(tx, post, viewer.user.id);
      const messageBody = fixedMessage(post);
      const pairKey = directConversationPairKey(viewer.user.id, post.authorId);
      // Use the same pair lock as the common DM creator, then lock an existing
      // request so accepting/rejecting it cannot race this message insertion.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`direct-message:${pairKey}`}))`);
      await tx.execute(sql`select id from conversations where type = 'dm' and dm_pair_key = ${pairKey} for update`);
      const [existing] = await tx.select().from(conversations).where(and(
        eq(conversations.type, "dm"), eq(conversations.dmPairKey, pairKey),
      )).limit(1);
      if (existing?.requestStatus === "rejected") {
        throw new ApiError(403, "message_request_rejected", "对方已拒绝这次消息请求，暂时不能再次发起。");
      }
      const [targetFollowsViewer] = await tx.select({ followerId: follows.followerId }).from(follows).where(and(
        eq(follows.followerId, post.authorId), eq(follows.followedId, viewer.user.id),
      )).limit(1);
      const requestStatus = existing?.requestStatus ?? (targetFollowsViewer ? "accepted" : "pending");
      const conversation = await ensureDirectConversationInTransaction(tx, {
        userA: viewer.user.id,
        userB: post.authorId,
        requestStatus,
        requestedById: existing?.requestedById ?? (requestStatus === "pending" ? viewer.user.id : null),
        reopenForUserIds: [viewer.user.id],
      });
      const conversationId = conversation.id;
      const idempotencyKey = `contact:${post.type}:${post.id}`;
      if (conversation.requestStatus === "pending") {
        if (conversation.requestedById !== viewer.user.id) {
          throw new ApiError(403, "message_request_accept_required", "请先接受这次消息请求，再回复对方。");
        }
        const [retry] = await tx.select({ id: messages.id }).from(messages).where(and(
          eq(messages.conversationId, conversationId), eq(messages.senderId, viewer.user.id),
          eq(messages.idempotencyKey, idempotencyKey),
        )).limit(1);
        if (!retry) {
          const [sent] = await tx.select({ id: messages.id }).from(messages).where(and(
            eq(messages.conversationId, conversationId), eq(messages.senderId, viewer.user.id),
            isNull(messages.deletedAt),
          )).limit(1);
          if (sent) {
            throw new ApiError(429, "message_request_pending", "消息请求已发送，等待对方接受后可以继续交流。");
          }
        }
      }
      const [message] = await tx.insert(messages).values({ conversationId, senderId: viewer.user.id, body: messageBody, idempotencyKey }).onConflictDoNothing().returning();
      await tx.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));
      return { conversationId, messageId: message?.id ?? null, created: Boolean(message), requestStatus: conversation.requestStatus };
    });
  });
}
