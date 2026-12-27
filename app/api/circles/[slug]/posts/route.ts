import { and, desc, eq, sql } from 'drizzle-orm';

import { ApiError, withApi } from '@/lib/server/api-response';
import { requireCampusMember } from '@/lib/server/auth/session';
import { circlePageLimit, circlePinnedContent, findVisibleCircle, publicCircleContent, readCircleCursor, writeCircleCursor } from '@/lib/server/circle-read';
import { hydratePosts } from '@/lib/server/data/posts';
import { getDatabase } from '@/lib/server/db/client';
import { circles, posts, profiles, users } from '@/lib/server/db/schema';

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { slug } = await params;
    const circle = await findVisibleCircle(slug, viewer.user.id);
    if (!circle) throw new ApiError(404, 'not_found', '圈子不存在或不可见。');
    const search = new URL(request.url).searchParams;
    const limit = circlePageLimit(search);
    const cursor = readCircleCursor(search.get('cursor'), circle.id, 'posts');
    const rows = await getDatabase().select({
      post: posts, profile: profiles, user: users, circle: circles,
      cursorAt: sql<string>`to_char(${posts.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    }).from(posts)
      .innerJoin(users, eq(users.id, posts.authorId))
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(circles, eq(circles.id, posts.circleId))
      .where(and(eq(posts.circleId, circle.id), publicCircleContent(viewer.user.id), cursor
        ? sql`(${posts.createdAt}, ${posts.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)` : undefined))
      .orderBy(desc(posts.createdAt), desc(posts.id)).limit(limit + 1);
    const selected = rows.slice(0, limit);
    const [items, pinnedItems] = await Promise.all([
      hydratePosts(selected, viewer.user.id),
      cursor ? Promise.resolve([]) : circlePinnedContent(circle.id, viewer.user.id),
    ]);
    const last = selected.at(-1);
    return {
      items, pinnedItems, pinnedPostIds: pinnedItems.map(item => item.id),
      nextCursor: rows.length > limit && last ? writeCircleCursor(circle.id, 'posts', last.cursorAt, last.post.id) : null,
    };
  });
}
