import { and, asc, count, eq, inArray, isNull, or } from "drizzle-orm";

import type { NameplateBadge } from "@/components/badge-nameplate";
import type { CampusAccessStatus } from "@/lib/campus-capabilities";
import type { IdentityMarkViewModel } from "@/lib/identity-recognition";
import { publicIdentityAccessStatus } from "@/lib/identity-recognition";
import { getPublicBadgeSummary } from "@/lib/server/badge-engine";
import { getDatabase } from "@/lib/server/db/client";
import {
  commentLikes,
  commentMedia,
  comments,
  mediaAssets,
  posts,
  profiles,
} from "@/lib/server/db/schema";
import { getPublicIdentitySummary } from "@/lib/server/identity";

export type PostCommentViewModel = {
  id: string;
  postId: string;
  anonymous: boolean;
  body: string;
  parentId: string | null;
  replyToUserId: string | null;
  deleted: boolean;
  createdAt: string;
  author: {
    id: string;
    nickname: string;
    initials: string;
    avatarMediaId: string | null;
    avatarUrl: string | null;
    campusAccessStatus: CampusAccessStatus;
    identityMark: IdentityMarkViewModel | null;
    primaryBadge: NameplateBadge | null;
  };
  stats: { likes: number };
  viewer: { owner: boolean; liked: boolean };
  replyTo: { id: string; nickname: string } | null;
  media: { id: string; publicUrl: string | null; width: number | null; height: number | null } | null;
};

export async function listPostComments(
  postId: string,
  viewerId: string,
  commentId?: string,
): Promise<PostCommentViewModel[]> {
  const db = getDatabase();
  const rows = await db
    .select({ comment: comments, profile: profiles, postType: posts.type })
    .from(comments)
    .innerJoin(posts, eq(posts.id, comments.postId))
    // A comment must not vanish from the list just because its author's profile
    // row is missing (synthetic or cleaned-up data) — the count query in
    // lib/server/data/posts.ts does not join profiles either, so a join here
    // would produce the "count is 1 but the list is empty" bug.
    .leftJoin(profiles, eq(profiles.userId, comments.authorId))
    .where(
      and(
        eq(comments.postId, postId),
        isNull(comments.deletedAt),
        commentId ? eq(comments.id, commentId) : undefined,
        or(
          eq(comments.authorId, viewerId),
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
    .orderBy(asc(comments.createdAt));
  const visibleIds = new Set(rows.map((row) => row.comment.id));
  const visibleRows = commentId
    ? rows
    : rows.filter((row) => !row.comment.parentId || visibleIds.has(row.comment.parentId));
  const ids = visibleRows.map((row) => row.comment.id);
  const replyToIds = visibleRows
    .filter((row) => row.postType !== "treehole")
    .map((row) => row.comment.replyToUserId)
    .filter((id): id is string => Boolean(id));
  const authorIds = [...new Set(visibleRows.filter((row) => row.postType !== "treehole").map((row) => row.comment.authorId))];
  const avatarIds = visibleRows
    .filter((row) => row.postType !== "treehole")
    .map((row) => row.profile?.avatarMediaId)
    .filter((id): id is string => Boolean(id));
  const [
    media,
    avatars,
    replyProfiles,
    likeRows,
    viewerLikes,
    authorBadges,
    authorIdentities,
  ] = await Promise.all([
    ids.length
      ? db
          .select({ commentId: commentMedia.commentId, media: mediaAssets })
          .from(commentMedia)
          .innerJoin(mediaAssets, eq(mediaAssets.id, commentMedia.mediaId))
          .where(inArray(commentMedia.commentId, ids))
      : [],
    avatarIds.length
      ? db
          .select({ id: mediaAssets.id, publicUrl: mediaAssets.publicUrl })
          .from(mediaAssets)
          .where(inArray(mediaAssets.id, [...new Set(avatarIds)]))
      : [],
    replyToIds.length
      ? db
          .select({ id: profiles.userId, nickname: profiles.nickname })
          .from(profiles)
          .where(inArray(profiles.userId, [...new Set(replyToIds)]))
      : [],
    ids.length
      ? db
          .select({ commentId: commentLikes.commentId, total: count() })
          .from(commentLikes)
          .where(inArray(commentLikes.commentId, ids))
          .groupBy(commentLikes.commentId)
      : [],
    ids.length
      ? db
          .select({ commentId: commentLikes.commentId })
          .from(commentLikes)
          .where(
            and(
              eq(commentLikes.userId, viewerId),
              inArray(commentLikes.commentId, ids),
            ),
          )
      : [],
    getPublicBadgeSummary(authorIds),
    getPublicIdentitySummary(authorIds),
  ]);

  return visibleRows.map(({ comment, profile, postType }) => ({
    id: comment.id,
    postId: comment.postId,
    anonymous: postType === "treehole",
    body: comment.deletedAt ? "该评论已删除" : comment.body,
    parentId: comment.parentId,
    replyToUserId: postType === "treehole" ? null : comment.replyToUserId,
    deleted: Boolean(comment.deletedAt),
    createdAt: comment.createdAt.toISOString(),
    author: postType === "treehole" ? {
      id: "",
      nickname: "匿名同学",
      initials: "匿",
      avatarMediaId: null,
      avatarUrl: null,
      campusAccessStatus: "unverified",
      identityMark: null,
      primaryBadge: null,
    } : {
      id: profile?.userId ?? comment.authorId,
      nickname: profile?.nickname ?? "同学",
      initials: profile?.initials ?? "同",
      avatarMediaId: profile?.avatarMediaId ?? null,
      avatarUrl:
        avatars.find((item) => item.id === profile?.avatarMediaId)?.publicUrl ??
        null,
      campusAccessStatus: publicIdentityAccessStatus(
        profile ? authorIdentities.get(profile.userId) : undefined,
      ),
      identityMark: profile ? (authorIdentities.get(profile.userId) ?? null) : null,
      primaryBadge: profile ? (authorBadges.get(profile.userId) ?? null) : null,
    },
    replyTo: comment.replyToUserId
      ? postType === "treehole"
        ? { id: "", nickname: "匿名同学" }
        : replyProfiles.find((item) => item.id === comment.replyToUserId) ?? null
      : null,
    media: (() => {
      const asset = media.find((item) => item.commentId === comment.id)?.media;
      return asset ? {
        id: asset.id,
        publicUrl: postType === "treehole" && asset.publicUrl
          ? `/api/media/public/asset/${asset.id}`
          : asset.publicUrl,
        width: asset.width,
        height: asset.height,
      } : null;
    })(),
    stats: {
      likes: Number(
        likeRows.find((item) => item.commentId === comment.id)?.total ?? 0,
      ),
    },
    viewer: {
      owner: viewerId === comment.authorId,
      liked: viewerLikes.some((item) => item.commentId === comment.id),
    },
  }));
}
