import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";

import type {
  CreatorAnalyticsViewModel,
  CreatorContentMetric,
} from "@/lib/creator-analytics";
import { getDatabase } from "@/lib/server/db/client";
import {
  comments,
  feedEvents,
  postLikes,
  posts,
  savedPosts,
} from "@/lib/server/db/schema";
import { getMembershipForUser } from "@/lib/server/membership";

export async function getCreatorAnalytics(
  userId: string,
): Promise<CreatorAnalyticsViewModel> {
  const db = getDatabase();
  const [postRows, membership] = await Promise.all([
    db
      .select({
        id: posts.id,
        title: posts.title,
        summary: posts.summary,
        publicationState: posts.publicationState,
        auditStatus: posts.auditStatus,
        publishedAt: posts.publishedAt,
        createdAt: posts.createdAt,
      })
      .from(posts)
      .where(and(eq(posts.authorId, userId), isNull(posts.deletedAt)))
      .orderBy(desc(posts.createdAt))
      .limit(200),
    getMembershipForUser(userId),
  ]);
  const ids = postRows.map((post) => post.id);
  const [eventRows, commentRows, likeRows, saveRows] = ids.length
    ? await Promise.all([
        db
          .select({ postId: feedEvents.postId, eventType: feedEvents.eventType, total: count() })
          .from(feedEvents)
          .where(inArray(feedEvents.postId, ids))
          .groupBy(feedEvents.postId, feedEvents.eventType),
        db
          .select({ postId: comments.postId, total: count() })
          .from(comments)
          .where(and(inArray(comments.postId, ids), isNull(comments.deletedAt)))
          .groupBy(comments.postId),
        db
          .select({ postId: postLikes.postId, total: count() })
          .from(postLikes)
          .where(inArray(postLikes.postId, ids))
          .groupBy(postLikes.postId),
        db
          .select({ postId: savedPosts.postId, total: count() })
          .from(savedPosts)
          .where(inArray(savedPosts.postId, ids))
          .groupBy(savedPosts.postId),
      ])
    : [[], [], [], []];
  const eventMap = new Map<string, Record<string, number>>();
  for (const row of eventRows) {
    eventMap.set(row.postId, {
      ...(eventMap.get(row.postId) ?? {}),
      [row.eventType]: Number(row.total),
    });
  }
  const countMap = (rows: Array<{ postId: string; total: number }>) =>
    new Map(rows.map((row) => [row.postId, Number(row.total)]));
  const commentMap = countMap(commentRows);
  const likeMap = countMap(likeRows);
  const saveMap = countMap(saveRows);
  const items: CreatorContentMetric[] = postRows.map((post) => ({
    postId: post.id,
    title: post.title || post.summary.slice(0, 30) || "未命名内容",
    publicationState: post.publicationState,
    auditStatus: post.auditStatus,
    publishedAt: post.publishedAt?.toISOString() ?? null,
    impressions: eventMap.get(post.id)?.impression ?? 0,
    opens: eventMap.get(post.id)?.open ?? 0,
    comments: commentMap.get(post.id) ?? 0,
    likes: likeMap.get(post.id) ?? 0,
    saves: saveMap.get(post.id) ?? 0,
  }));
  const totals = items.reduce(
    (result, item) => ({
      impressions: result.impressions + item.impressions,
      opens: result.opens + item.opens,
      comments: result.comments + item.comments,
      likes: result.likes + item.likes,
      saves: result.saves + item.saves,
    }),
    { impressions: 0, opens: 0, comments: 0, likes: 0, saves: 0 },
  );
  return {
    membershipTier: membership.tier,
    canCompare: membership.limits.contentComparison,
    canExport: membership.limits.reportExport,
    totals,
    items,
  };
}

function csvCell(value: string | number) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function creatorAnalyticsCsv(data: CreatorAnalyticsViewModel) {
  const rows = [
    ["内容 ID", "标题", "发布状态", "审核状态", "发布时间", "曝光", "打开", "评论", "点赞", "收藏"],
    ...data.items.map((item) => [
      item.postId,
      item.title,
      item.publicationState,
      item.auditStatus,
      item.publishedAt ?? "",
      item.impressions,
      item.opens,
      item.comments,
      item.likes,
      item.saves,
    ]),
  ];
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}
