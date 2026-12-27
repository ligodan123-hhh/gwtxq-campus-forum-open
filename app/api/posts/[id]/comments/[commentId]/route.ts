import { and, eq, isNull } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { resolveCasesForRemovedTarget } from "@/lib/server/automated-moderation";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { commentMedia, comments, mediaAssets, posts } from "@/lib/server/db/schema";
import { revokeCommentCircleContributionFact } from "@/lib/server/circle-governance";
import { enqueueContentReconciliation, processContentReconciliation, type ContentReconciliationKey } from "@/lib/server/content-reconciliation";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id, commentId } = await params;
    const db = getDatabase();
    const [comment] = await db
      .select()
      .from(comments)
      .where(
        and(
          eq(comments.id, commentId),
          eq(comments.postId, id),
          isNull(comments.deletedAt),
        ),
      )
      .limit(1);
    if (!comment) throw new ApiError(404, "not_found", "评论不存在。");
    if (comment.authorId !== viewer.user.id)
      throw new ApiError(403, "forbidden", "只能删除自己的评论。");
    const { jobs, commentCount, visibleMediaIds } = await db.transaction(async (tx) => {
      const deletedAt = new Date();
      const [deleted] = await tx
        .update(comments)
        .set({ body: "", deletedAt, updatedAt: deletedAt })
        .where(and(eq(comments.id, commentId), isNull(comments.deletedAt)))
        .returning({ id: comments.id });
      if (!deleted) throw new ApiError(404, "not_found", "评论不存在。");
      const media = await tx.select({ mediaId: commentMedia.mediaId, ownerId: mediaAssets.ownerId }).from(commentMedia)
        .innerJoin(mediaAssets, eq(mediaAssets.id, commentMedia.mediaId))
        .where(eq(commentMedia.commentId, commentId));
      await tx
        .delete(commentMedia)
        .where(eq(commentMedia.commentId, commentId));
      await revokeCommentCircleContributionFact(tx, { commentId, userId: viewer.user.id, revokedAt: deletedAt });
      // 评论删掉后，指向它的未结案件也要结掉，别让监控把它当作待审积压。
      await resolveCasesForRemovedTarget(tx, {
        targetType: "comment",
        targetIds: [commentId],
        at: deletedAt,
      });
      const [post] = await tx.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, id)).limit(1);
      const jobs: ContentReconciliationKey[] = [
        ...media.map(({ mediaId }) => ({ kind: "media" as const, subjectId: mediaId })),
        { kind: "user", subjectId: viewer.user.id },
        ...(post && post.authorId !== viewer.user.id ? [{ kind: "user" as const, subjectId: post.authorId }] : []),
      ];
      await enqueueContentReconciliation(tx, jobs);
      const remainingComments = await tx.select({ id: comments.id, parentId: comments.parentId }).from(comments)
        .where(and(eq(comments.postId, id), isNull(comments.deletedAt)));
      const remainingIds = new Set(remainingComments.map((entry) => entry.id));
      const commentCount = remainingComments.filter((entry) => !entry.parentId || remainingIds.has(entry.parentId)).length;
      return {
        jobs,
        commentCount,
        visibleMediaIds: new Set(media.filter(item => item.ownerId === viewer.user.id).map(item => item.mediaId)),
      };
    });
    const remaining = new Map(jobs.map(job => [`${job.kind}:${job.subjectId}`, job]));
    for (const job of jobs) {
      try {
        if (!(await processContentReconciliation(job)).pending) remaining.delete(`${job.kind}:${job.subjectId}`);
      } catch { /* The durable record remains claimable after lease expiry. */ }
    }
    return {
      id: commentId,
      deleted: true,
      cleanupPending: [...remaining.values()]
        .filter(job => job.kind === "media" && visibleMediaIds.has(job.subjectId))
        .map(job => job.subjectId),
      reconciliationPending: remaining.size > 0,
      commentCount,
    };
  });
}
