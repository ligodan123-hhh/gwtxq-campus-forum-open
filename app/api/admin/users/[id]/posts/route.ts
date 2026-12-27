import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  circles,
  comments,
  mediaAssets,
  moderationActions,
  moderationCases,
  postLikes,
  postMedia,
  posts,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

/** 后台在用户工作台里直接读取该用户的内容，方便边看边判断，不必跳到内容审核再搜索。 */
export type AdminUserPostItemViewModel = {
  id: string;
  type: string;
  title: string;
  body: string;
  summary: string;
  anonymous: boolean;
  visibility: string;
  auditStatus: string;
  publicationState: string;
  deleted: boolean;
  riskLevel: string;
  createdAt: string;
  updatedAt: string;
  circleName: string | null;
  counts: { comments: number; likes: number; media: number };
  media: Array<{
    id: string;
    url: string | null;
    width: number | null;
    height: number | null;
    mimeType: string;
  }>;
  activeActionTypes: string[];
  openCaseId: string | null;
};

const USER_ID_SCHEMA = z.string().uuid();
const QUERY_SCHEMA = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

function parseQuery(search: URLSearchParams) {
  const parsed = QUERY_SCHEMA.safeParse({
    limit: search.get("limit") ?? undefined,
    offset: search.get("offset") ?? undefined,
  });
  return parsed.success ? parsed.data : { limit: 20, offset: 0 };
}

function groupCounts(rows: Array<{ postId: string | null; value: number | string }>) {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (!row.postId) continue;
    map.set(row.postId, Number(row.value) || 0);
  }
  return map;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    await requirePlatformCapability("content.review");
    const { id: userId } = await params;
    const targetUserId = USER_ID_SCHEMA.parse(userId);
    const { limit, offset } = parseQuery(new URL(request.url).searchParams);
    const db = getDatabase();

    const rows = await db
      .select({ post: posts, circleName: circles.name })
      .from(posts)
      .leftJoin(circles, eq(circles.id, posts.circleId))
      .where(eq(posts.authorId, targetUserId))
      .orderBy(desc(posts.createdAt), desc(posts.id))
      .limit(limit + 1)
      .offset(offset);

    const page = rows.slice(0, limit);
    const postIds = page.map((row) => row.post.id);
    if (!postIds.length) return { items: [], nextOffset: null };

    const [commentRows, likeRows, mediaRows, actionRows, caseRows] =
      await Promise.all([
        db
          .select({ postId: comments.postId, value: count() })
          .from(comments)
          .where(
            and(inArray(comments.postId, postIds), isNull(comments.deletedAt)),
          )
          .groupBy(comments.postId),
        db
          .select({ postId: postLikes.postId, value: count() })
          .from(postLikes)
          .where(inArray(postLikes.postId, postIds))
          .groupBy(postLikes.postId),
        db
          .select({
            postId: postMedia.postId,
            id: mediaAssets.id,
            url: mediaAssets.publicUrl,
            width: mediaAssets.width,
            height: mediaAssets.height,
            mimeType: mediaAssets.mimeType,
          })
          .from(postMedia)
          .innerJoin(mediaAssets, eq(mediaAssets.id, postMedia.mediaId))
          .where(inArray(postMedia.postId, postIds))
          .orderBy(postMedia.postId, postMedia.position),
        db
          .select({
            targetId: moderationActions.targetId,
            actionType: moderationActions.actionType,
          })
          .from(moderationActions)
          .where(
            and(
              eq(moderationActions.targetType, "post"),
              eq(moderationActions.status, "active"),
              inArray(moderationActions.targetId, postIds),
            ),
          ),
        db
          .select({ id: moderationCases.id, targetId: moderationCases.targetId })
          .from(moderationCases)
          .where(
            and(
              eq(moderationCases.targetType, "post"),
              inArray(moderationCases.status, ["open", "in_review"]),
              inArray(moderationCases.targetId, postIds),
            ),
          ),
      ]);

    const commentCounts = groupCounts(commentRows);
    const likeCounts = groupCounts(likeRows);
    const mediaByPost = new Map<
      string,
      AdminUserPostItemViewModel["media"]
    >();
    for (const row of mediaRows) {
      const list = mediaByPost.get(row.postId) ?? [];
      list.push({
        id: row.id,
        url: row.url ?? null,
        width: row.width ?? null,
        height: row.height ?? null,
        mimeType: row.mimeType,
      });
      mediaByPost.set(row.postId, list);
    }
    const actionsByPost = new Map<string, string[]>();
    for (const row of actionRows) {
      const list = actionsByPost.get(row.targetId) ?? [];
      list.push(row.actionType);
      actionsByPost.set(row.targetId, list);
    }
    const caseByPost = new Map<string, string>();
    for (const row of caseRows) caseByPost.set(row.targetId, row.id);

    const items: AdminUserPostItemViewModel[] = page.map(({ post, circleName }) => {
      const media = mediaByPost.get(post.id) ?? [];
      return {
        id: post.id,
        type: post.type,
        title: post.title,
        body: post.body,
        summary: post.summary,
        anonymous: post.anonymous,
        visibility: post.visibility,
        auditStatus: post.auditStatus,
        publicationState: post.publicationState,
        deleted: Boolean(post.deletedAt),
        riskLevel: post.moderationRiskLevel,
        createdAt: post.createdAt.toISOString(),
        updatedAt: post.updatedAt.toISOString(),
        circleName: circleName ?? null,
        counts: {
          comments: commentCounts.get(post.id) ?? 0,
          likes: likeCounts.get(post.id) ?? 0,
          media: media.length,
        },
        media,
        activeActionTypes: actionsByPost.get(post.id) ?? [],
        openCaseId: caseByPost.get(post.id) ?? null,
      };
    });

    return {
      items,
      nextOffset: rows.length > limit ? offset + limit : null,
    };
  });
}