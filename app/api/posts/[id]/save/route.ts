import { and, count, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { findPost } from "@/lib/server/data/posts";
import { getDatabase } from "@/lib/server/db/client";
import { notifications, savedPosts } from "@/lib/server/db/schema";
import { isUuid } from "@/lib/server/ids";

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
      throw new ApiError(400, "invalid_input", "收藏状态无效。");
    const [existing] = await db.select().from(savedPosts).where(and(eq(savedPosts.postId, id), eq(savedPosts.userId, viewer.user.id))).limit(1);
    const saved = parsedInput?.success ? parsedInput.data.active : !existing;
    if (!saved) await db.delete(savedPosts).where(and(eq(savedPosts.postId, id), eq(savedPosts.userId, viewer.user.id)));
    else {
      await db.insert(savedPosts).values({ postId: id, userId: viewer.user.id }).onConflictDoNothing();
      if (!existing && post.authorId !== viewer.user.id) await db.insert(notifications).values({
        recipientId: post.authorId,
        actorId: viewer.user.id,
        category: "likes",
        eventKey: `save:${viewer.user.id}:${id}`,
        entityType: "post",
        entityId: id,
        title: "收藏了你的帖子",
        body: "",
      }).onConflictDoNothing();
    }
    const [total] = await db.select({ value: count() }).from(savedPosts).where(eq(savedPosts.postId, id));
    return { saved, total: Number(total?.value ?? 0) };
  });
}
