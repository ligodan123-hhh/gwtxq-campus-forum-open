import { and, count, eq, isNull } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  comments,
  feedEvents,
  organizationMembers,
  postLikes,
  posts,
  savedPosts,
} from "@/lib/server/db/schema";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const { id } = await params;
    const db = getDatabase();
    const [post] = await db
      .select({
        id: posts.id,
        authorId: posts.authorId,
        organizationId: posts.organizationId,
      })
      .from(posts)
      .where(and(eq(posts.id, id), isNull(posts.deletedAt)))
      .limit(1);
    if (!post) throw new ApiError(404, "post_not_found", "内容不存在或已删除。");
    let allowed = post.authorId === viewer.user.id;
    if (!allowed && post.organizationId) {
      const [membership] = await db
        .select({ role: organizationMembers.role })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, post.organizationId),
            eq(organizationMembers.userId, viewer.user.id),
          ),
        )
        .limit(1);
      allowed = Boolean(membership);
    }
    if (!allowed)
      throw new ApiError(403, "analytics_forbidden", "只能查看自己运营内容的创作数据。");

    const [eventRows, [commentRow], [likeRow], [saveRow]] = await Promise.all([
      db
        .select({ eventType: feedEvents.eventType, total: count() })
        .from(feedEvents)
        .where(eq(feedEvents.postId, id))
        .groupBy(feedEvents.eventType),
      db
        .select({ total: count() })
        .from(comments)
        .where(and(eq(comments.postId, id), isNull(comments.deletedAt))),
      db.select({ total: count() }).from(postLikes).where(eq(postLikes.postId, id)),
      db.select({ total: count() }).from(savedPosts).where(eq(savedPosts.postId, id)),
    ]);
    const events = new Map(
      eventRows.map((row) => [row.eventType, Number(row.total)]),
    );
    return {
      postId: id,
      impressions: events.get("impression") ?? 0,
      opens: events.get("open") ?? 0,
      comments: Number(commentRow?.total ?? 0),
      likes: Number(likeRow?.total ?? 0),
      saves: Number(saveRow?.total ?? 0),
    };
  });
}
