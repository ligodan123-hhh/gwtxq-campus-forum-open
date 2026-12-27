import { and, count, desc, eq, inArray } from "drizzle-orm";

import { mediaVariantUrl } from "@/lib/media-variants";
import type {
  ModerationReviewContextViewModel,
  ModerationReviewMedia,
} from "@/lib/moderation-review-context";
import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  commentMedia,
  comments,
  contentRiskEvaluations,
  mediaAssets,
  moderationActions,
  moderationCases,
  postMedia,
  posts,
  profiles,
  reports,
  users,
} from "@/lib/server/db/schema";

const COMMENT_CONTEXT_LIMIT = 200;

function toMedia(input: {
  media: typeof mediaAssets.$inferSelect;
  ownerType: "post" | "comment";
  ownerId: string;
  position: number;
}): ModerationReviewMedia {
  return {
    id: input.media.id,
    ownerType: input.ownerType,
    ownerId: input.ownerId,
    thumbnailUrl: mediaVariantUrl(input.media.publicUrl, "thumb"),
    detailUrl: mediaVariantUrl(input.media.publicUrl, "detail"),
    mimeType: input.media.mimeType,
    width: input.media.width,
    height: input.media.height,
    position: input.position,
  };
}

export async function loadModerationReviewContext(
  targetType: "post" | "comment",
  targetId: string,
): Promise<ModerationReviewContextViewModel> {
  const db = getDatabase();
  let target: {
    authorId: string;
    body: string;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
    auditStatus: string;
    moderationVisibility: string;
    moderationRiskLevel: "LOW" | "MEDIUM" | "HIGH";
    moderationRiskScore: number;
    moderationReasonCodes: string[];
  };
  let targetTitle: string;
  let parentPost: typeof posts.$inferSelect;
  let targetProfile: typeof profiles.$inferSelect;
  let targetUser: typeof users.$inferSelect;
  if (targetType === "post") {
    const [row] = await db
      .select({ post: posts, profile: profiles, user: users })
      .from(posts)
      .innerJoin(profiles, eq(profiles.userId, posts.authorId))
      .innerJoin(users, eq(users.id, posts.authorId))
      .where(eq(posts.id, targetId))
      .limit(1);
    if (!row) {
      throw new ApiError(404, "review_target_not_found", "审核对象不存在。");
    }
    target = row.post;
    targetTitle = row.post.title || row.post.body.slice(0, 80) || "帖子内容";
    parentPost = row.post;
    targetProfile = row.profile;
    targetUser = row.user;
  } else {
    const [row] = await db
      .select({ comment: comments, post: posts, profile: profiles, user: users })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .innerJoin(profiles, eq(profiles.userId, comments.authorId))
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(eq(comments.id, targetId))
      .limit(1);
    if (!row) {
      throw new ApiError(404, "review_target_not_found", "审核对象不存在。");
    }
    target = row.comment;
    targetTitle = row.comment.body.slice(0, 80) || "评论内容";
    parentPost = row.post;
    targetProfile = row.profile;
    targetUser = row.user;
  }
  const postId = parentPost.id;
  const authorId = target.authorId;

  const [postMediaRows, commentRows, commentCountRows, reportRows, riskRows, actionRows, priorCaseRows] =
    await Promise.all([
      db
        .select({ media: mediaAssets, position: postMedia.position })
        .from(postMedia)
        .innerJoin(mediaAssets, eq(mediaAssets.id, postMedia.mediaId))
        .where(
          and(
            eq(postMedia.postId, postId),
            eq(mediaAssets.status, "ready"),
          ),
        )
        .orderBy(postMedia.position),
      db
        .select({ comment: comments, profile: profiles, user: users })
        .from(comments)
        .innerJoin(profiles, eq(profiles.userId, comments.authorId))
        .innerJoin(users, eq(users.id, comments.authorId))
        .where(eq(comments.postId, postId))
        .orderBy(comments.createdAt, comments.id)
        .limit(COMMENT_CONTEXT_LIMIT),
      db.select({ value: count() }).from(comments).where(eq(comments.postId, postId)),
      db
        .select({
          id: reports.id,
          reason: reports.reason,
          detail: reports.detail,
          status: reports.status,
          createdAt: reports.createdAt,
        })
        .from(reports)
        .where(
          and(
            eq(reports.targetType, targetType),
            eq(reports.targetId, targetId),
          ),
        )
        .orderBy(desc(reports.createdAt)),
      db
        .select()
        .from(contentRiskEvaluations)
        .where(
          and(
            eq(contentRiskEvaluations.targetType, targetType),
            eq(contentRiskEvaluations.targetId, targetId),
          ),
        )
        .orderBy(desc(contentRiskEvaluations.createdAt))
        .limit(20),
      db
        .select({
          id: moderationActions.id,
          actionType: moderationActions.actionType,
          status: moderationActions.status,
          createdAt: moderationActions.createdAt,
        })
        .from(moderationActions)
        .where(eq(moderationActions.subjectUserId, authorId))
        .orderBy(desc(moderationActions.createdAt))
        .limit(10),
      db
        .select({ id: moderationCases.id })
        .from(moderationCases)
        .where(eq(moderationCases.targetOwnerId, authorId)),
    ]);

  const commentIds = commentRows.map(({ comment }) => comment.id);
  const commentMediaRows = commentIds.length
    ? await db
        .select({
          commentId: commentMedia.commentId,
          media: mediaAssets,
        })
        .from(commentMedia)
        .innerJoin(mediaAssets, eq(mediaAssets.id, commentMedia.mediaId))
        .where(
          and(
            inArray(commentMedia.commentId, commentIds),
            eq(mediaAssets.status, "ready"),
          ),
        )
    : [];
  const mediaByComment = new Map<string, ModerationReviewMedia[]>();
  for (const row of commentMediaRows) {
    const list = mediaByComment.get(row.commentId) ?? [];
    list.push(
      toMedia({
        media: row.media,
        ownerType: "comment",
        ownerId: row.commentId,
        position: list.length,
      }),
    );
    mediaByComment.set(row.commentId, list);
  }

  const targetMedia = [
    ...postMediaRows.map(({ media, position }) =>
      toMedia({ media, ownerType: "post", ownerId: postId, position }),
    ),
    ...(targetType === "comment" ? mediaByComment.get(targetId) ?? [] : []),
  ];
  const totalComments = Number(commentCountRows[0]?.value ?? 0);
  const activeRestrictionCount = actionRows.filter(
    (item) => item.status === "active",
  ).length;

  return {
    target: {
      targetType,
      targetId,
      postId,
      title: targetTitle,
      body: target.body,
      createdAt: target.createdAt.toISOString(),
      updatedAt: target.updatedAt.toISOString(),
      deletedAt: target.deletedAt?.toISOString() ?? null,
      auditStatus: target.auditStatus,
      moderationVisibility: target.moderationVisibility,
      riskLevel: target.moderationRiskLevel,
      riskScore: target.moderationRiskScore,
      riskReasonCodes: target.moderationReasonCodes,
      author: {
        id: targetProfile.userId,
        nickname: targetProfile.nickname,
        handle: targetUser.handle,
        campusAccessStatus: targetUser.campusAccessStatus,
        lifecycleStatus: targetUser.lifecycleStatus,
        joinedAt: targetUser.createdAt.toISOString(),
      },
    },
    parentPost:
      targetType === "comment"
        ? {
            id: parentPost.id,
            title: parentPost.title,
            body: parentPost.body,
            auditStatus: parentPost.auditStatus,
            moderationVisibility: parentPost.moderationVisibility,
            deletedAt: parentPost.deletedAt?.toISOString() ?? null,
          }
        : null,
    media: targetMedia,
    comments: {
      items: commentRows.map(({ comment, profile, user }) => ({
        id: comment.id,
        parentId: comment.parentId,
        author: {
          id: profile.userId,
          nickname: profile.nickname,
          handle: user.handle,
        },
        body: comment.body,
        auditStatus: comment.auditStatus,
        moderationVisibility: comment.moderationVisibility,
        riskLevel: comment.moderationRiskLevel,
        deletedAt: comment.deletedAt?.toISOString() ?? null,
        createdAt: comment.createdAt.toISOString(),
        media: mediaByComment.get(comment.id) ?? [],
        isReviewTarget: targetType === "comment" && comment.id === targetId,
      })),
      total: totalComments,
      truncated: totalComments > commentRows.length,
    },
    reports: reportRows.map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
    })),
    automatedRiskHistory: riskRows.map((item) => ({
      id: item.id,
      riskLevel: item.riskLevel,
      riskScore: item.riskScore,
      visibility: item.visibility,
      reasonCodes: item.reasonCodes,
      evaluator: item.evaluator,
      materialEdit: item.materialEdit,
      createdAt: item.createdAt.toISOString(),
    })),
    authorGovernance: {
      activeRestrictionCount,
      priorCaseCount: priorCaseRows.length,
      recentActions: actionRows.map((item) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
      })),
    },
  };
}
