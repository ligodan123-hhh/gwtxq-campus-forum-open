import { and, eq, isNull } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { requireConversationMember } from "@/lib/server/data/conversations";
import { findPost } from "@/lib/server/data/posts";
import { getDatabase } from "@/lib/server/db/client";
import {
  circles,
  comments,
  messages,
  organizations,
  posts,
  profiles,
  reports,
  workflowRecords,
} from "@/lib/server/db/schema";
import type {
  ReportRecordViewModel,
  ReportTargetType,
} from "@/lib/reports";

export function toReportViewModel(
  report: typeof reports.$inferSelect,
): ReportRecordViewModel {
  return {
    id: report.id,
    caseId: report.caseId,
    targetType: report.targetType,
    targetId: report.targetId,
    targetTitle: report.targetTitle,
    reason: report.reason,
    detail: report.detail,
    targetSnapshot: report.targetSnapshot,
    status: report.status,
    handlingNote: report.handlingNote,
    createdAt: report.createdAt.toISOString(),
    updatedAt: report.updatedAt.toISOString(),
    resolvedAt: report.resolvedAt?.toISOString() ?? null,
  };
}

export async function resolveReportTarget(
  viewerId: string,
  targetType: ReportTargetType,
  targetId: string,
  options: { staffAccess?: boolean } = {},
) {
  const db = getDatabase();

  if (targetType === "post") {
    if (options.staffAccess) {
      const [row] = await db
        .select({ post: posts, author: profiles, circle: circles })
        .from(posts)
        .innerJoin(profiles, eq(profiles.userId, posts.authorId))
        .leftJoin(circles, eq(circles.id, posts.circleId))
        .where(eq(posts.id, targetId))
        .limit(1);
      if (!row) throw new ApiError(404, "not_found", "内容不存在。");
      return {
        title: row.post.title || row.post.summary || "帖子内容",
        ownerId: row.post.authorId,
        snapshot: {
          title: row.post.title || "帖子内容",
          excerpt: (row.post.body || row.post.summary || "").slice(0, 500),
          ownerId: row.post.authorId,
          authorName: row.author.nickname,
          circleName: row.circle?.name,
          createdAt: row.post.createdAt.toISOString(),
          type: row.post.type,
          auditStatus: row.post.auditStatus,
          riskLevel: row.post.moderationRiskLevel,
          riskScore: row.post.moderationRiskScore,
          riskReasonCodes: row.post.moderationReasonCodes,
          ruleVersion: row.post.moderationRuleVersion,
          moderationVisibility: row.post.moderationVisibility,
          searchEligible: row.post.searchEligible,
          recommendationEligible: row.post.recommendationEligible,
          deletedAt: row.post.deletedAt?.toISOString() ?? null,
        },
      };
    }
    const post = await findPost(targetId, viewerId);
    if (!post) throw new ApiError(404, "not_found", "内容不存在或不可见。");
    if (post.author.id === viewerId)
      throw new ApiError(400, "invalid_target", "不能举报自己发布的内容。");
    return {
      title: post.title || post.summary || "帖子内容",
      ownerId: post.author.id,
      snapshot: {
        title: post.title || "帖子内容",
        excerpt: (post.body || post.summary || "").slice(0, 500),
        ownerId: post.author.id,
        authorName: post.author.nickname,
        circleName: post.circle?.name,
        createdAt: post.createdAt,
        type: post.type,
      },
    };
  }

  if (targetType === "comment") {
    const [comment] = await db
      .select()
      .from(comments)
      .where(
        options.staffAccess
          ? eq(comments.id, targetId)
          : and(eq(comments.id, targetId), isNull(comments.deletedAt)),
      )
      .limit(1);
    if (!comment)
      throw new ApiError(404, "not_found", "评论不存在或已删除。");
    if (!options.staffAccess && comment.authorId === viewerId)
      throw new ApiError(400, "invalid_target", "不能举报自己的评论。");
    if (
      !options.staffAccess &&
      !(
        comment.moderationVisibility === "public" &&
        (comment.auditStatus === "approved" ||
          (comment.auditStatus === "pending" &&
            comment.moderationRiskLevel === "LOW"))
      )
    )
      throw new ApiError(404, "not_found", "评论不存在或不可见。");
    if (!options.staffAccess && !(await findPost(comment.postId, viewerId)))
      throw new ApiError(404, "not_found", "评论所属内容不可见。");
    const [author] = await db
      .select({ nickname: profiles.nickname })
      .from(profiles)
      .where(eq(profiles.userId, comment.authorId))
      .limit(1);
    return {
      title: comment.body.slice(0, 80) || "评论内容",
      ownerId: comment.authorId,
      snapshot: {
        title: "评论内容",
        excerpt: comment.body.slice(0, 500),
        ownerId: comment.authorId,
        authorName: author?.nickname,
        postId: comment.postId,
        createdAt: comment.createdAt.toISOString(),
        auditStatus: comment.auditStatus,
        riskLevel: comment.moderationRiskLevel,
        riskScore: comment.moderationRiskScore,
        riskReasonCodes: comment.moderationReasonCodes,
        ruleVersion: comment.moderationRuleVersion,
        moderationVisibility: comment.moderationVisibility,
      },
    };
  }

  if (targetType === "user") {
    if (!options.staffAccess && targetId === viewerId)
      throw new ApiError(400, "invalid_target", "不能举报自己。");
    const [profile] = await db
      .select({ nickname: profiles.nickname })
      .from(profiles)
      .where(eq(profiles.userId, targetId))
      .limit(1);
    if (!profile) throw new ApiError(404, "not_found", "用户不存在。");
    return {
      title: profile.nickname,
      ownerId: targetId,
      snapshot: {
        title: profile.nickname,
        ownerId: targetId,
        authorName: profile.nickname,
      },
    };
  }

  if (targetType === "circle") {
    const [circle] = await db
      .select()
      .from(circles)
      .where(eq(circles.id, targetId))
      .limit(1);
    if (!circle || (!options.staffAccess && circle.visibility !== "public"))
      throw new ApiError(404, "not_found", "圈子不存在或不可见。");
    return {
      title: circle.name,
      ownerId: circle.ownerId,
      snapshot: {
        title: circle.name,
        excerpt: circle.description.slice(0, 500),
        ownerId: circle.ownerId,
        circleName: circle.name,
        slug: circle.slug,
        lifecycleStatus: circle.lifecycleStatus,
        archivedAt: circle.archivedAt?.toISOString() ?? null,
        archiveReason: circle.archiveReason,
        visibility: circle.visibility,
        auditStatus: circle.auditStatus,
        createdAt: circle.createdAt.toISOString(),
      },
    };
  }

  if (targetType === "organization") {
    const [organization] = await db
      .select()
      .from(organizations)
      .where(
        options.staffAccess
          ? eq(organizations.id, targetId)
          : and(
              eq(organizations.id, targetId),
              eq(organizations.status, "active"),
              isNull(organizations.deletedAt),
            ),
      )
      .limit(1);
    if (!organization)
      throw new ApiError(404, "not_found", "校园组织不存在或不可见。");
    if (!options.staffAccess && organization.createdBy === viewerId) {
      throw new ApiError(400, "invalid_target", "不能举报自己负责的校园组织。");
    }
    return {
      title: organization.name,
      ownerId: organization.createdBy,
      snapshot: {
        title: organization.name,
        excerpt: organization.bio.slice(0, 500),
        ownerId: organization.createdBy,
        slug: organization.slug,
        status: organization.status,
        official: organization.official,
        createdAt: organization.createdAt.toISOString(),
      },
    };
  }

  if (targetType === "transaction") {
    const [workflow] = await db
      .select()
      .from(workflowRecords)
      .where(eq(workflowRecords.id, targetId))
      .limit(1);
    if (!workflow)
      throw new ApiError(404, "not_found", "协作事项不存在。");
    const participant = workflow.participantId;
    if (
      !options.staffAccess &&
      workflow.ownerId !== viewerId &&
      participant !== viewerId
    ) {
      throw new ApiError(403, "workflow_forbidden", "你不能举报与自己无关的协作事项。");
    }
    const subjectUserId =
      options.staffAccess || workflow.ownerId !== viewerId
        ? workflow.ownerId
        : participant;
    return {
      title: `${workflow.entityType} 协作事项`,
      ownerId: subjectUserId,
      snapshot: {
        title: "协作事项",
        ownerId: subjectUserId,
        entityType: workflow.entityType,
        entityId: workflow.entityId,
        stage: workflow.stage,
        status: workflow.status,
        dueAt: workflow.dueAt?.toISOString() ?? null,
        createdAt: workflow.createdAt.toISOString(),
      },
    };
  }

  const [message] = await db
    .select()
    .from(messages)
    .where(
      options.staffAccess
        ? eq(messages.id, targetId)
        : and(eq(messages.id, targetId), isNull(messages.deletedAt)),
    )
    .limit(1);
  if (!message) throw new ApiError(404, "not_found", "消息不存在或已删除。");
  if (!options.staffAccess)
    await requireConversationMember(message.conversationId, viewerId);
  if (!options.staffAccess && message.senderId === viewerId)
    throw new ApiError(400, "invalid_target", "不能举报自己发送的消息。");
  const [sender] = await db
    .select({ nickname: profiles.nickname })
    .from(profiles)
    .where(eq(profiles.userId, message.senderId))
    .limit(1);
  return {
    title: message.body.slice(0, 80) || "聊天消息",
    ownerId: message.senderId,
    snapshot: {
      title: "聊天消息",
      excerpt: message.body.slice(0, 500),
      ownerId: message.senderId,
      authorName: sender?.nickname,
      conversationId: message.conversationId,
      kind: message.kind,
      createdAt: message.createdAt.toISOString(),
    },
  };
}
