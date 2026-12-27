import { and, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import { ApiError } from '@/lib/server/api-response';
import { hydratePosts } from '@/lib/server/data/posts';
import { getDatabase } from '@/lib/server/db/client';
import { blocks, circles, contentOperations, posts, profiles, users } from '@/lib/server/db/schema';

/** Same public/owner boundary used by the legacy circle detail resource. */
export async function findVisibleCircle(slug: string, viewerId: string) {
  const [circle] = await getDatabase().select().from(circles).where(and(
    eq(circles.slug, slug),
    or(and(eq(circles.visibility, 'public'), eq(circles.auditStatus, 'approved')), eq(circles.ownerId, viewerId)),
  )).limit(1);
  return circle ?? null;
}

export function publicCircleContent(viewerId: string) {
  return and(eq(posts.auditStatus, 'approved'), eq(posts.visibility, 'public'),
    eq(posts.moderationVisibility, 'public'), eq(posts.publicationState, 'published'), isNull(posts.deletedAt),
    sql`not exists (select 1 from ${blocks} where (${blocks.blockerId} = ${viewerId} and ${blocks.blockedId} = ${posts.authorId}) or (${blocks.blockerId} = ${posts.authorId} and ${blocks.blockedId} = ${viewerId}))`);
}

const pageSchema = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });
const cursorSchema = z.object({
  v: z.literal(1), scope: z.string().uuid(), kind: z.enum(['posts', 'members']),
  at: z.string().datetime({ precision: 6 }), id: z.string().uuid(),
}).strict();
type CircleCursor = z.infer<typeof cursorSchema>;

export function circlePageLimit(search: URLSearchParams) {
  return pageSchema.parse({ limit: search.get('limit') ?? undefined }).limit;
}

export function readCircleCursor(value: string | null, scope: string, kind: CircleCursor['kind']) {
  if (value === null) return null;
  try {
    if (!value || value.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('invalid');
    const decoded = Buffer.from(value, 'base64url');
    if (decoded.toString('base64url') !== value) throw new Error('invalid');
    const cursor = cursorSchema.parse(JSON.parse(decoded.toString('utf8')));
    if (cursor.scope !== scope || cursor.kind !== kind) throw new Error('wrong_scope');
    return cursor;
  } catch {
    throw new ApiError(400, 'invalid_cursor', '翻页位置无效，请刷新列表后重试。');
  }
}

export function writeCircleCursor(scope: string, kind: CircleCursor['kind'], at: string, id: string) {
  return Buffer.from(JSON.stringify({ v: 1, scope, kind, at, id })).toString('base64url');
}

/** Bounded independent pin projection; hidden/unpublished/blocked posts never enter it. */
export async function circlePinnedContent(circleId: string, viewerId: string) {
  const at = new Date();
  const rows = await getDatabase().select({ post: posts, profile: profiles, user: users, circle: circles })
    .from(contentOperations)
    .innerJoin(posts, eq(posts.id, contentOperations.postId))
    .innerJoin(users, eq(users.id, posts.authorId))
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(circles, eq(circles.id, posts.circleId))
    .where(and(eq(contentOperations.circleId, circleId), eq(posts.circleId, circleId),
      eq(contentOperations.slot, 'circle_pinned'), eq(contentOperations.status, 'active'),
      lte(contentOperations.startsAt, at), or(isNull(contentOperations.endsAt), gte(contentOperations.endsAt, at)),
      publicCircleContent(viewerId)))
    .orderBy(desc(contentOperations.weight), desc(contentOperations.createdAt), desc(posts.id))
    .limit(3);
  const unique = rows.filter((row, index) => rows.findIndex(other => other.post.id === row.post.id) === index);
  return hydratePosts(unique, viewerId);
}
