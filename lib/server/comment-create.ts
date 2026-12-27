import { createHash, createHmac } from "node:crypto";
import { and, count, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  auditStatusForRisk,
  enqueueAutomatedReviewCase,
  moderationVisibilityForRisk,
} from "@/lib/server/automated-moderation";
import {
  requireCampusMember,
  requireCommunityMutation,
} from "@/lib/server/auth/session";
import { canViewPost, findPost } from "@/lib/server/data/posts";
import { enqueueContentReconciliation, processContentReconciliation } from "@/lib/server/content-reconciliation";
import { isUuid } from "@/lib/server/ids";
import { listPostComments } from "@/lib/server/data/post-comments";
import { getDatabase, type Database, type DatabaseTransaction } from "@/lib/server/db/client";
import {
  commentMedia,
  commentSubmissionRequests,
  comments,
  contentRiskEvaluations,
  follows,
  mediaAssets,
  notifications,
  posts,
} from "@/lib/server/db/schema";
import { recordServerCircleContributionFact } from "@/lib/server/circle-governance";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import {
  createGrowthMutationFeedback,
  readGrowthScore,
} from "@/lib/server/growth-feedback";
import { recordFirstCommentGrowthFact } from "@/lib/server/growth";
import { contentRiskUserMessage } from "@/lib/content-risk";
import { notifyUserPush } from "@/lib/server/push/sender";

const schema = z
  .object({
    body: z.string().trim().max(2_000).default(""),
    parentId: z.string().uuid().nullable().optional(),
    replyToCommentId: z.string().uuid().nullable().optional(),
    replyToUserId: z.string().uuid().nullable().optional(),
    mediaId: z.string().uuid().nullable().optional(),
    idempotencyKey: z.string().uuid().refine((key) => key[14] === "4", "请求标识无效。").optional(),
    expectedAccountId: z.string().uuid().optional(),
  })
  .refine(
    (value) => value.body.length > 0 || Boolean(value.mediaId),
    "评论内容不能为空。",
  );

type RequestIdentity = { keyHash: string; fingerprint: string };
function requestIdentity(postId: string, input: z.infer<typeof schema>): RequestIdentity | null {
  if (!input.idempotencyKey) return null;
  const canonical = JSON.stringify([postId, input.body, input.replyToCommentId ?? input.parentId ?? null, input.mediaId ?? null]);
  return {
    keyHash: createHash("sha256").update(input.idempotencyKey).digest("hex"),
    fingerprint: createHmac("sha256", input.idempotencyKey).update(canonical).digest("hex"),
  };
}

async function lookupRequest(db: Database | DatabaseTransaction, authorId: string, identity: RequestIdentity) {
  const [request] = await db.select().from(commentSubmissionRequests).where(and(
    eq(commentSubmissionRequests.authorId, authorId),
    eq(commentSubmissionRequests.keyHash, identity.keyHash),
  )).limit(1);
  if (!request) return null;
  if (request.fingerprint !== identity.fingerprint) throw new ApiError(409, "idempotency_conflict", "这次评论的内容已变化，请重新提交。");
  if (!request.commentId) throw new ApiError(410, "comment_unavailable", "原评论已不可用。");
  const [comment] = await db.select().from(comments).where(and(
    eq(comments.id, request.commentId), eq(comments.authorId, authorId),
  )).limit(1);
  if (!comment || comment.deletedAt) throw new ApiError(410, "comment_unavailable", "原评论已不可用。");
  return comment;
}

async function projectReplay(db: Database, postId: string, authorId: string, comment: typeof comments.$inferSelect) {
  // Legacy partially committed submissions may lack their first-comment fact.
  // Lock the content while checking its current state and inserting the fact:
  // a concurrent deletion or moderation update cannot race a stale read.
  const repaired = await db.transaction(async tx => {
    const [post] = await tx.select().from(posts).where(eq(posts.id, postId)).for("share").limit(1);
    if (!post || !(await canViewPost(tx, post, authorId)))
      throw new ApiError(404, "not_found", "帖子不存在或不可见。");
    const [current] = await tx.select().from(comments).where(and(
      eq(comments.id, comment.id), eq(comments.postId, postId), eq(comments.authorId, authorId),
    )).for("update").limit(1);
    if (!current || current.deletedAt) throw new ApiError(410, "comment_unavailable", "原评论已不可用。");
    const eligible = current.auditStatus === "approved" && current.moderationVisibility === "public" && authorId !== post.authorId;
    if (eligible) await recordFirstCommentGrowthFact(tx, authorId, current.id);
    const circleEligible = current.auditStatus === "approved" && current.moderationVisibility === "public" && Boolean(post.circleId);
    if (circleEligible && post.circleId) await recordServerCircleContributionFact(tx, {
      eventKey: `circle-comment:${current.id}`, circleId: post.circleId, userId: authorId,
      type: "valid_comment", entityType: "comment", entityId: current.id,
    });
    await enqueueContentReconciliation(tx, [{ kind: "user", subjectId: authorId }]);
    return { current };
  });
  comment = repaired.current;
  try { await processContentReconciliation({ kind: "user", subjectId: authorId }); }
  catch { /* The durable job remains claimable, including after lease expiry. */ }
  const [publicComment] = await listPostComments(postId, authorId, comment.id);
  if (!publicComment) throw new ApiError(410, "comment_unavailable", "原评论已不可用。");
  const [total] = await db.select({ value: count() }).from(comments).where(and(
    eq(comments.postId, postId), isNull(comments.deletedAt), or(
      eq(comments.authorId, authorId), and(eq(comments.moderationVisibility, "public"), or(
        eq(comments.auditStatus, "approved"), and(eq(comments.auditStatus, "pending"), eq(comments.moderationRiskLevel, "LOW")),
      )),
    ),
  ));
  return { ...publicComment, auditStatus: comment.auditStatus, moderationRiskLevel: comment.moderationRiskLevel,
    moderationVisibility: comment.moderationVisibility, commentCount: Number(total?.value ?? 0) };
}

export async function createComment(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
  mode: "legacy" | "idempotent",
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("comment.publish");
    const { id } = await params;
    if (!isUuid(id)) throw new ApiError(404, "not_found", "帖子不存在或不可见。");
    const input = schema.parse(await request.json());
    if (mode === "legacy" && input.idempotencyKey) throw new ApiError(400, "idempotency_endpoint_required", "请使用安全的评论提交入口。");
    if (mode === "idempotent" && !input.idempotencyKey) throw new ApiError(400, "idempotency_key_required", "缺少评论提交标识。");
    if (mode === "idempotent" && !input.expectedAccountId) throw new ApiError(400, "expected_account_required", "无法确认评论所属账号，请重新打开页面。");
    if (mode === "idempotent" && input.expectedAccountId?.toLowerCase() !== viewer.user.id.toLowerCase()) {
      throw new ApiError(409, "account_changed", "登录账号已变化，请返回原账号后再处理这条评论。");
    }
    const growthScoreBefore = await readGrowthScore(viewer.user.id);
    const db = getDatabase();
    const post = await findPost(id, viewer.user.id);
    if (!post) throw new ApiError(404, "not_found", "帖子不存在。");
    const identity = requestIdentity(id, input);
    if (identity) {
      const replay = await lookupRequest(db, viewer.user.id, identity);
      if (replay) return projectReplay(db, id, viewer.user.id, replay);
    }
    if (post.authorId !== viewer.user.id && post.commentPermission === "off")
      throw new ApiError(403, "comments_disabled", "作者已关闭这条内容的评论。");
    if (
      post.authorId !== viewer.user.id &&
      post.commentPermission === "contacts"
    ) {
      const relationships = await db
        .select({ followerId: follows.followerId, followedId: follows.followedId })
        .from(follows)
        .where(
          inArray(follows.followerId, [viewer.user.id, post.authorId]),
        );
      const mutual =
        relationships.some(
          (item) =>
            item.followerId === viewer.user.id &&
            item.followedId === post.authorId,
        ) &&
        relationships.some(
          (item) =>
            item.followerId === post.authorId &&
            item.followedId === viewer.user.id,
        );
      if (!mutual)
        throw new ApiError(
          403,
          "comments_contacts_only",
          "作者仅允许互相关注的同学评论。",
        );
    }
    const [ownedMedia] = input.mediaId
      ? await db
        .select({ id: mediaAssets.id, auditStatus: mediaAssets.auditStatus })
        .from(mediaAssets)
        .where(
          and(
            eq(mediaAssets.id, input.mediaId),
            eq(mediaAssets.ownerId, viewer.user.id),
            eq(mediaAssets.status, "ready"),
          ),
        )
        .limit(1)
      : [];
    if (input.mediaId && !ownedMedia)
      throw new ApiError(
        403,
        "invalid_media",
        "图片不存在或不属于当前账号。",
      );
    const targetCommentId = input.replyToCommentId ?? input.parentId ?? null;
    const [targetComment] = targetCommentId
      ? await db
          .select({
            id: comments.id,
            parentId: comments.parentId,
            authorId: comments.authorId,
          })
          .from(comments)
          .where(and(eq(comments.id, targetCommentId), eq(comments.postId, id)))
          .limit(1)
      : [];
    if (targetCommentId && !targetComment)
      throw new ApiError(400, "invalid_parent", "回复目标不存在。");
    const rootParentId = targetComment
      ? (targetComment.parentId ?? targetComment.id)
      : null;
    const replyToUserId = targetComment?.authorId ?? null;
    if (input.parentId && !targetComment)
      throw new ApiError(400, "invalid_parent", "回复目标不存在。");
    const risk = await evaluateContentRiskWithActiveRules(
      {
        body: input.body,
        mediaAuditStatuses: ownedMedia ? [ownedMedia.auditStatus] : [],
      },
      { authorId: viewer.user.id, targetType: "comment" },
    );
    if (risk.riskLevel === "HIGH")
      throw new ApiError(422, "content_blocked", contentRiskUserMessage("comment"));
    const recipientId = replyToUserId && replyToUserId !== viewer.user.id
      ? replyToUserId : post.authorId !== viewer.user.id ? post.authorId : null;
    const anonymous = post.type === "treehole";
    const notificationBody = anonymous ? "点击查看匿名回应。" : input.body || "[图片]";
    const result = await db.transaction(async (tx) => {
      // Serialize comment creation with deletion of the parent post. The
      // earlier visibility check alone can become stale before this write.
      const [activePost] = await tx.select().from(posts)
        .where(eq(posts.id, id)).for("share").limit(1);
      if (!activePost || !(await canViewPost(tx, activePost, viewer.user.id)))
        throw new ApiError(404, "not_found", "帖子不存在或不可见。");
      if (identity) {
        const [claim] = await tx.insert(commentSubmissionRequests).values({
          authorId: viewer.user.id, keyHash: identity.keyHash, fingerprint: identity.fingerprint, postId: id,
        }).onConflictDoNothing({ target: [commentSubmissionRequests.authorId, commentSubmissionRequests.keyHash] }).returning();
        if (!claim) {
          const replay = await lookupRequest(tx, viewer.user.id, identity);
          if (!replay) throw new Error("Comment request claim disappeared");
          return { comment: replay, replayed: true };
        }
      }
      // The author may have changed comment permissions after the initial
      // read. Recheck only new writes; an existing submission remains
      // replayable while its post is still visible.
      if (activePost.authorId !== viewer.user.id && activePost.commentPermission === "off")
        throw new ApiError(403, "comments_disabled", "作者已关闭这条内容的评论。");
      if (activePost.authorId !== viewer.user.id && activePost.commentPermission === "contacts") {
        const relationships = await tx.select({ followerId: follows.followerId, followedId: follows.followedId })
          .from(follows).where(inArray(follows.followerId, [viewer.user.id, activePost.authorId]));
        const mutual = relationships.some(item => item.followerId === viewer.user.id && item.followedId === activePost.authorId) &&
          relationships.some(item => item.followerId === activePost.authorId && item.followedId === viewer.user.id);
        if (!mutual) throw new ApiError(403, "comments_contacts_only", "作者仅允许互相关注的同学评论。");
      }
      const created = await tx
        .insert(comments)
        .values({
          postId: id,
          authorId: viewer.user.id,
          body: input.body,
          parentId: rootParentId,
          replyToUserId,
          auditStatus: auditStatusForRisk(risk.riskLevel),
          moderationRiskLevel: risk.riskLevel,
          moderationVisibility: moderationVisibilityForRisk(risk.riskLevel),
          moderationRiskScore: risk.riskScore,
          moderationReasonCodes: risk.reasonCodes,
          moderationRuleVersion: risk.ruleVersion,
          moderationEvaluatedAt: new Date(),
        })
        .returning();
      if (created[0]) {
        await tx.insert(contentRiskEvaluations).values({
          targetType: "comment",
          targetId: created[0].id,
          contentRevision: risk.contentRevision,
          riskLevel: risk.riskLevel,
          riskScore: risk.riskScore,
          visibility: risk.visibility,
          reasonCodes: risk.reasonCodes,
          ruleVersion: risk.ruleVersion,
          evaluator: risk.algorithmVersion,
          materialEdit: false,
        });
      }
      if (created[0] && risk.riskLevel === "MEDIUM") {
        await enqueueAutomatedReviewCase(tx, {
          targetType: "comment",
          targetId: created[0].id,
          ownerId: viewer.user.id,
          title: input.body.slice(0, 80) || "图片评论",
          risk,
        });
      }
      if (created[0] && input.mediaId)
        await tx
          .insert(commentMedia)
          .values({ commentId: created[0].id, mediaId: input.mediaId });
      const comment = created[0];
      if (!comment) throw new Error("Comment insert returned no row");
      if (comment.auditStatus === "approved" && post.authorId !== viewer.user.id)
        await recordFirstCommentGrowthFact(tx, viewer.user.id, comment.id);
      if (comment.auditStatus === "approved" && post.circleId) await recordServerCircleContributionFact(tx, {
        eventKey: `circle-comment:${comment.id}`, circleId: post.circleId, userId: viewer.user.id,
        type: "valid_comment", entityType: "comment", entityId: comment.id,
      });
      if (identity) await tx.update(commentSubmissionRequests).set({ commentId: comment.id }).where(and(
        eq(commentSubmissionRequests.authorId, viewer.user.id), eq(commentSubmissionRequests.keyHash, identity.keyHash),
      ));
      if (recipientId && comment.auditStatus === "approved") await tx.insert(notifications).values({
        recipientId, actorId: anonymous ? null : viewer.user.id, category: "comments",
        eventKey: `${rootParentId ? "reply" : "comment"}:${comment.id}`, entityType: "post", entityId: id,
        title: rootParentId ? "回复了你的评论" : "评论了你的帖子", body: notificationBody,
      }).onConflictDoNothing();
      await enqueueContentReconciliation(tx, [{ kind: "user", subjectId: viewer.user.id }]);
      return { comment, replayed: false };
    });
    const { comment } = result;
    if (result.replayed) return projectReplay(db, id, viewer.user.id, comment);
    // Mirror the in-DB notification with a push. `recipientId` already resolves
    // to either the replied-to comment author or the post author, and never to
    // the commenter themselves.
    if (recipientId && comment && comment.auditStatus === "approved") {
      notifyUserPush(recipientId, {
        title:
          rootParentId
            ? `${anonymous ? "匿名同学" : viewer.profile.nickname} 回复了你的评论`
            : `${anonymous ? "匿名同学" : viewer.profile.nickname} 评论了你的帖子`,
        body: notificationBody,
        category: rootParentId ? "comment-reply" : "comment",
        data: { screen: "post-detail", postId: id },
      });
    }
    let reconciliationPending = true;
    let newlyUnlocked: Array<{ badgeId: string; level: number }> = [];
    try {
      const result = await processContentReconciliation({ kind: "user", subjectId: viewer.user.id });
      reconciliationPending = result.pending;
      newlyUnlocked = result.newlyUnlocked;
    } catch { /* The committed job will be retried by the scheduler. */ }
    const [total] = await db
      .select({ value: count() })
      .from(comments)
      .where(
        and(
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
      );
    // Return the same public projection as GET; raw rows contain account IDs.
    const [publicComment] = await listPostComments(id, viewer.user.id, comment.id);
    return {
      ...publicComment,
      auditStatus: comment.auditStatus,
      moderationRiskLevel: comment.moderationRiskLevel,
      moderationVisibility: comment.moderationVisibility,
      commentCount: Number(total?.value ?? 0),
      growthFeedback: await createGrowthMutationFeedback({
        userId: viewer.user.id,
        scoreBefore: growthScoreBefore,
        newlyUnlocked,
        confirmation: {
          state: "IMMEDIATE",
          action: "comment",
          message: reconciliationPending ? "回应成功，成长信息稍后更新。" : "回应成功，成长记录已更新。",
        },
      }),
    };
  });
}
