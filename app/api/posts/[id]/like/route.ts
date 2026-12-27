import { and, count, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { findPost } from "@/lib/server/data/posts";
import { getDatabase } from "@/lib/server/db/client";
import { notifications, postLikes } from "@/lib/server/db/schema";
import { isUuid } from "@/lib/server/ids";
import { notifyUserPush } from "@/lib/server/push/sender";

const inputSchema = z.object({ active: z.boolean() });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("social.interact");
    const { id } = await params;
    if (!isUuid(id)) throw new ApiError(404, "not_found", "帖子不存在。");
    const db = getDatabase();
    const post = await findPost(id, viewer.user.id);
    if (!post) throw new ApiError(404, "not_found", "帖子不存在。" );
    const rawInput = await request.json().catch(() => null);
    const parsedInput = rawInput === null ? null : inputSchema.safeParse(rawInput);
    if (parsedInput && !parsedInput.success)
      throw new ApiError(400, "invalid_input", "点赞状态无效。");
    const [existing] = await db.select().from(postLikes).where(and(eq(postLikes.postId, id), eq(postLikes.userId, viewer.user.id))).limit(1);
    const liked = parsedInput?.success ? parsedInput.data.active : !existing;
    if (!liked) {
      await db.delete(postLikes).where(and(eq(postLikes.postId, id), eq(postLikes.userId, viewer.user.id)));
    } else {
      await db.insert(postLikes).values({ postId: id, userId: viewer.user.id }).onConflictDoNothing();
      if (!existing && post.authorId !== viewer.user.id) await db.insert(notifications).values({
        recipientId: post.authorId,
        actorId: viewer.user.id,
        category: "likes",
        eventKey: `like:${viewer.user.id}:${id}`,
        entityType: "post",
        entityId: id,
        title: "赞了你的帖子",
        body: "",
      }).onConflictDoNothing();
      // Push to the author on a brand-new like by someone else; never notify
      // the operator about their own action. Fire-and-forget: a push failure
      // must not fail the like itself.
      if (!existing && post.authorId !== viewer.user.id) {
        notifyUserPush(post.authorId, {
          title: `${viewer.profile.nickname} 赞了你的帖子`,
          body: "",
          category: "like",
          data: { screen: "post-detail", postId: id },
        });
      }
    }
    const [total] = await db.select({ value: count() }).from(postLikes).where(eq(postLikes.postId, id));
    return { liked, total: Number(total?.value ?? 0) };
  });
}
