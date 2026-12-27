import { and, count, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { evaluateBadgesForUser } from "@/lib/server/badge-engine";
import { findPost } from "@/lib/server/data/posts";
import { getDatabase } from "@/lib/server/db/client";
import { commentLikes, comments, posts } from "@/lib/server/db/schema";

const inputSchema = z.object({ active: z.boolean() });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("social.interact");
    const { id, commentId } = await params;
    const db = getDatabase();
    if (!(await findPost(id, viewer.user.id)))
      throw new ApiError(404, "not_found", "帖子不存在。");
    const [comment] = await db
      .select({ comment: comments, post: posts })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .where(
        and(
          eq(comments.id, commentId),
          eq(comments.postId, id),
          isNull(comments.deletedAt),
          or(
            eq(comments.authorId, viewer.user.id),
            and(
              eq(comments.moderationVisibility, "public"),
              or(
                eq(comments.auditStatus, "approved"),
                and(
                  eq(comments.auditStatus, "pending"),
                  eq(comments.moderationRiskLevel, "LOW"),
                ),
              ),
            ),
          ),
        ),
      )
      .limit(1);
    if (!comment) throw new ApiError(404, "not_found", "评论不存在。");
    if (comment.comment.authorId === viewer.user.id)
      throw new ApiError(400, "self_like", "不能给自己的评论点赞。");
    const rawInput = await request.json().catch(() => null);
    const parsedInput = rawInput === null ? null : inputSchema.safeParse(rawInput);
    if (parsedInput && !parsedInput.success)
      throw new ApiError(400, "invalid_input", "点赞状态无效。");
    const [existing] = await db
      .select()
      .from(commentLikes)
      .where(
        and(
          eq(commentLikes.commentId, commentId),
          eq(commentLikes.userId, viewer.user.id),
        ),
      )
      .limit(1);
    const liked = parsedInput?.success ? parsedInput.data.active : !existing;
    if (!liked)
      await db
        .delete(commentLikes)
        .where(
          and(
            eq(commentLikes.commentId, commentId),
            eq(commentLikes.userId, viewer.user.id),
          ),
        );
    else
      await db
        .insert(commentLikes)
        .values({ commentId, userId: viewer.user.id })
        .onConflictDoNothing();
    const [total] = await db
      .select({ value: count() })
      .from(commentLikes)
      .where(eq(commentLikes.commentId, commentId));
    if (comment.post.type === "treehole")
      await evaluateBadgesForUser(comment.comment.authorId, {
        allowDowngrade: false,
      });
    return { liked, total: Number(total?.value ?? 0) };
  });
}
