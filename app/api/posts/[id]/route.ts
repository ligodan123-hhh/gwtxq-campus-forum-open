import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  auditStatusForRisk,
  enqueueAutomatedReviewCase,
  moderationVisibilityForRisk,
  resolveCasesForRemovedTarget,
} from "@/lib/server/automated-moderation";
import {
  requireCommunityMutation,
  requireViewer,
} from "@/lib/server/auth/session";
import {
  createContentEditPolicy,
  type EditableContentField,
} from "@/lib/content-management";
import { getCampusCapabilities } from "@/lib/campus-capabilities";
import { findPost } from "@/lib/server/data/posts";
import { getDatabase } from "@/lib/server/db/client";
import {
  commentMedia,
  comments,
  circleContributionEvents,
  contentRiskEvaluations,
  growthEvents,
  mediaAssets,
  organizationMembers,
  postMedia,
  postScheduleExecutions,
  posts,
  notifications,
  workflowRecords,
} from "@/lib/server/db/schema";
import { evaluateBadgesForUser } from "@/lib/server/badge-engine";
import { cleanupUnreferencedMedia } from "@/lib/server/media-lifecycle";
import { enqueueContentReconciliation, processContentReconciliation, type ContentReconciliationKey } from "@/lib/server/content-reconciliation";
import { validateScheduledAt } from "@/lib/publishing";
import { requireCampusPlaceForUsage } from "@/lib/server/campus-places";
import { normalizeCampusRealLifePost } from "@/lib/server/campus-real-life-posts";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import { contentRiskUserMessage } from "@/lib/content-risk";
import { sanitizeMarketFeatureData } from "@/lib/market-pricing";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  summary: z.string().trim().max(500).optional(),
  body: z.string().trim().max(20_000).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  status: z.string().trim().max(40).optional(),
  publicationState: z.enum(["scheduled", "published", "stopped"]).optional(),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  visibility: z.enum(["public", "followers", "private"]).optional(),
  commentPermission: z.enum(["everyone", "contacts", "off"]).optional(),
  contentDisclosure: z
    .enum(["original", "repost", "ai_assisted", "ai_generated"])
    .optional(),
  sourceNote: z.string().trim().max(500).optional(),
  locationLabel: z.string().trim().max(80).optional(),
  campusPlaceId: z.string().uuid().nullable().optional(),
  coverMediaId: z.string().uuid().nullable().optional(),
  mediaIds: z.array(z.string().uuid()).max(9).optional(),
  featureData: z
    .record(
      z.string(),
      z.union([
        z.string(),
        z.number(),
        z.boolean(),
        z.array(z.string()),
        z.null(),
      ]),
    )
    .optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const { id } = await params;
    const post = await findPost(id, (await requireViewer()).user.id);
    if (!post) throw new ApiError(404, "not_found", "帖子不存在或不可见。");
    return post;
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("content.edit");
    const { id } = await params;
    const input = patchSchema.parse(await request.json());
    const db = getDatabase();
    const [existing] = await db
      .select({
        authorId: posts.authorId,
        organizationId: posts.organizationId,
        type: posts.type,
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        tags: posts.tags,
        status: posts.status,
        featureData: posts.featureData,
        publicationState: posts.publicationState,
        scheduledAt: posts.scheduledAt,
        auditStatus: posts.auditStatus,
        sourceNote: posts.sourceNote,
        campusPlaceId: posts.campusPlaceId,
        locationLabel: posts.locationLabel,
        coverMediaId: posts.coverMediaId,
        contentDisclosure: posts.contentDisclosure,
      })
      .from(posts)
      .where(
        and(
          eq(posts.id, id),
          isNull(posts.deletedAt),
        ),
      )
      .limit(1);
    if (!existing)
      throw new ApiError(403, "forbidden", "只能管理自己发布的内容。");
    let canManage = existing.authorId === viewer.user.id;
    if (!canManage && existing.organizationId) {
      const [membership] = await db
        .select({ role: organizationMembers.role })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, existing.organizationId),
            eq(organizationMembers.userId, viewer.user.id),
            inArray(organizationMembers.role, ["owner", "admin", "editor"]),
          ),
        )
        .limit(1);
      canManage = Boolean(membership);
    }
    if (!canManage)
      throw new ApiError(403, "forbidden", "没有权限管理该账号发布的内容。");
    if (
      (input.contentDisclosure === "ai_assisted" ||
        input.contentDisclosure === "ai_generated") &&
      input.contentDisclosure !== existing.contentDisclosure &&
      !(await isPlatformFeatureEnabled("aiDisclosureUi"))
    )
      throw new ApiError(
        409,
        "feature_unavailable",
        "AI 内容声明能力当前已暂停，历史声明仍会保留展示。",
      );
    const hasContentUpdate = Boolean(
      input.title !== undefined ||
      input.summary !== undefined ||
      input.body !== undefined ||
      input.tags !== undefined ||
      input.featureData !== undefined ||
      input.campusPlaceId !== undefined ||
      input.sourceNote !== undefined ||
      input.locationLabel !== undefined ||
      input.coverMediaId !== undefined ||
      input.contentDisclosure !== undefined ||
      input.mediaIds !== undefined,
    );
    let hasWorkflow = false;
    if (hasContentUpdate || input.status !== undefined) {
      const [workflow] = await db
        .select({ id: workflowRecords.id })
        .from(workflowRecords)
        .where(
          and(
            eq(workflowRecords.entityId, id),
            inArray(workflowRecords.status, [
              "pending",
              "active",
              "awaiting_confirmation",
              "completed",
            ]),
          ),
        )
        .limit(1);
      hasWorkflow = Boolean(workflow);
    }
    if (hasContentUpdate) {
      const policy = createContentEditPolicy({
        type: existing.type,
        status: existing.status,
        hasWorkflow,
      });
      if (!policy.canEdit)
        throw new ApiError(409, "content_locked", policy.reason ?? "当前状态不可编辑。");
      if (input.body !== undefined && policy.lockedFields.body && input.body !== existing.body)
        throw new ApiError(409, "field_locked", policy.lockedFields.body);
      if (
        input.campusPlaceId !== undefined &&
        input.campusPlaceId !== existing.campusPlaceId &&
        policy.lockedFields.campusPlaceId
      ) {
        throw new ApiError(409, "field_locked", policy.lockedFields.campusPlaceId);
      }
      const changedLockedField = Object.entries(input.featureData ?? {}).find(
        ([key, value]) =>
          policy.lockedFields[key as EditableContentField] &&
          JSON.stringify(value) !== JSON.stringify(existing.featureData?.[key]),
      );
      if (changedLockedField) {
        throw new ApiError(
          409,
          "field_locked",
          policy.lockedFields[changedLockedField[0] as EditableContentField] ??
            "已有同学参与，这项关键信息不能再修改。",
        );
      }
    }
    if (
      input.status !== undefined &&
      input.status !== existing.status &&
      hasWorkflow &&
      !["daily", "circle", "treehole"].includes(existing.type)
    ) {
      throw new ApiError(
        409,
        "workflow_active",
        "已有协作事项，请到任务中心按双方流程处理状态。",
      );
    }
    const allowedStatus: Record<typeof posts.$inferSelect.type, string[]> = {
      daily: ["active", "hidden", "closed"],
      circle: ["active", "hidden", "closed"],
      market: ["active", "reserved", "sold", "hidden"],
      errand: ["active", "in_progress", "completed", "cancelled", "hidden"],
      skills: ["active", "hidden", "closed"],
      buddy: ["active", "hidden", "closed"],
      lost: ["active", "found", "returned", "closed", "hidden"],
      treehole: ["active", "hidden", "closed"],
    };
    if (input.status && !allowedStatus[existing.type].includes(input.status))
      throw new ApiError(400, "invalid_status", "该内容不支持目标状态。");
    const ownedMedia = input.mediaIds?.length
      ? await db
        .select({ id: mediaAssets.id, auditStatus: mediaAssets.auditStatus })
        .from(mediaAssets)
        .where(
          and(
            inArray(mediaAssets.id, input.mediaIds),
            eq(mediaAssets.ownerId, viewer.user.id),
            eq(mediaAssets.status, "ready"),
          ),
        )
      : [];
    if (input.mediaIds && ownedMedia.length !== input.mediaIds.length)
      throw new ApiError(403, "invalid_media", "图片不存在、尚未处理完成或不属于当前账号。");
    const previousMedia =
      hasContentUpdate
      ? await db
          .select({
            mediaId: postMedia.mediaId,
            position: postMedia.position,
            auditStatus: mediaAssets.auditStatus,
          })
          .from(postMedia)
          .innerJoin(mediaAssets, eq(mediaAssets.id, postMedia.mediaId))
          .where(eq(postMedia.postId, id))
      : [];
    if (
      input.contentDisclosure === "repost" &&
      !(input.sourceNote ?? existing.sourceNote).trim()
    )
      throw new ApiError(400, "source_required", "转载内容需要填写来源说明。");
    if (
      input.coverMediaId &&
      !(input.mediaIds ?? previousMedia.map((item) => item.mediaId)).includes(
        input.coverMediaId,
      )
    )
      throw new ApiError(400, "cover_media_invalid", "封面必须来自内容图片。");

    const nextPublicationState =
      input.publicationState ?? existing.publicationState;
    let nextScheduledAt = existing.scheduledAt;
    if (
      nextPublicationState === "scheduled" &&
      (input.publicationState !== undefined || input.scheduledAt !== undefined)
    ) {
      const schedule = validateScheduledAt({
        type: existing.type,
        scheduledAt:
          input.scheduledAt ?? existing.scheduledAt?.toISOString() ?? null,
      });
      if (!schedule.valid)
        throw new ApiError(400, schedule.code, schedule.message);
      if (!schedule.date)
        throw new ApiError(400, "schedule_required", "请选择定时发布时间。");
      nextScheduledAt = schedule.date;
    }
    if (
      nextPublicationState === "published" &&
      existing.publicationState !== "published" &&
      existing.auditStatus !== "approved"
    )
      throw new ApiError(
        409,
        "audit_pending",
        "内容尚未通过审核，不能提前公开。",
      );

    let normalizedFeatureData = input.featureData
      ? sanitizeMarketFeatureData(existing.type, input.featureData)
      : input.featureData;
    let normalizedCampusPlaceId = input.campusPlaceId;
    let normalizedLocationLabel = input.locationLabel;
    let buddyCriticalChange: "time" | "place" | "time_and_place" | null = null;
    if (
      (existing.type === "errand" || existing.type === "buddy") &&
      (input.featureData !== undefined || input.campusPlaceId !== undefined)
    ) {
      const campusPlaceId = input.campusPlaceId === undefined
        ? existing.campusPlaceId
        : input.campusPlaceId;
      const campusPlace = await requireCampusPlaceForUsage(
        campusPlaceId,
        existing.type === "errand" ? "help" : "meeting",
      );
      const mergedFeatureData = {
        ...existing.featureData,
        ...(input.featureData ?? {}),
      };
      const previousStartsAt = String(existing.featureData.startsAt ?? "");
      const nextStartsAt = String(mergedFeatureData.startsAt ?? "");
      const previousEndsAt = String(existing.featureData.endsAt ?? "");
      const nextEndsAt = String(mergedFeatureData.endsAt ?? "");
      const timeChanged = existing.type === "buddy" &&
        (previousStartsAt !== nextStartsAt || previousEndsAt !== nextEndsAt);
      const placeChanged = existing.type === "buddy" && campusPlaceId !== existing.campusPlaceId;
      const normalized = normalizeCampusRealLifePost({
        type: existing.type,
        featureData: mergedFeatureData,
        campusPlace,
        scheduledAt: nextPublicationState === "scheduled" ? nextScheduledAt : null,
        allowPastBuddyStart: existing.type === "buddy" && !timeChanged,
      });
      normalizedFeatureData = normalized.featureData as typeof input.featureData;
      normalizedCampusPlaceId = campusPlace?.id ?? null;
      normalizedLocationLabel = normalized.locationLabel;
      buddyCriticalChange = timeChanged && placeChanged
        ? "time_and_place"
        : timeChanged
          ? "time"
          : placeChanged
            ? "place"
            : null;
    }

    const nextFeatureData = normalizedFeatureData ?? existing.featureData;
    const nextCampusPlaceId =
      normalizedCampusPlaceId === undefined
        ? existing.campusPlaceId
        : normalizedCampusPlaceId;
    const nextLocationLabel =
      normalizedLocationLabel === undefined
        ? existing.locationLabel
        : normalizedLocationLabel;
    const previousMediaIds = previousMedia
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((item) => item.mediaId);
    const nextMediaIds = input.mediaIds ?? previousMediaIds;
    const nextCoverMediaId =
      input.coverMediaId === undefined
        ? existing.coverMediaId
        : input.coverMediaId;
    const hasMaterialEdit = Boolean(
      (input.title !== undefined && input.title !== existing.title) ||
      (input.summary !== undefined && input.summary !== existing.summary) ||
      (input.body !== undefined && input.body !== existing.body) ||
      (input.tags !== undefined &&
        JSON.stringify(input.tags) !== JSON.stringify(existing.tags)) ||
      (input.sourceNote !== undefined && input.sourceNote !== existing.sourceNote) ||
      (input.contentDisclosure !== undefined &&
        input.contentDisclosure !== existing.contentDisclosure) ||
      nextCampusPlaceId !== existing.campusPlaceId ||
      nextLocationLabel !== existing.locationLabel ||
      nextCoverMediaId !== existing.coverMediaId ||
      JSON.stringify(nextFeatureData) !== JSON.stringify(existing.featureData) ||
      JSON.stringify(nextMediaIds) !== JSON.stringify(previousMediaIds),
    );
    const risk = hasMaterialEdit
      ? await evaluateContentRiskWithActiveRules(
          {
            title: input.title ?? existing.title,
            summary: input.summary ?? existing.summary,
            body: input.body ?? existing.body,
            sourceNote: input.sourceNote ?? existing.sourceNote,
            locationLabel: nextLocationLabel,
            tags: input.tags ?? existing.tags,
            mediaAuditStatuses:
              input.mediaIds !== undefined
                ? ownedMedia.map((item) => item.auditStatus)
                : previousMedia.map((item) => item.auditStatus),
          },
          {
            authorId: viewer.user.id,
            targetType: "post",
            excludeTargetId: id,
          },
        )
      : null;
    if (risk?.riskLevel === "HIGH")
      throw new ApiError(422, "content_blocked", contentRiskUserMessage("post"));

    const {
      mediaIds,
      campusPlaceId: _campusPlaceId,
      featureData: _featureData,
      locationLabel: _locationLabel,
      scheduledAt: _scheduledAt,
      publicationState: _publicationState,
      ...postUpdates
    } = input;
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(posts)
        .set({
          ...postUpdates,
          ...(normalizedFeatureData !== undefined ? { featureData: normalizedFeatureData } : {}),
          ...(normalizedCampusPlaceId !== undefined ? { campusPlaceId: normalizedCampusPlaceId } : {}),
          ...(normalizedLocationLabel !== undefined ? { locationLabel: normalizedLocationLabel } : {}),
          publicationState: nextPublicationState,
          scheduledAt:
            nextPublicationState === "scheduled" ? nextScheduledAt : null,
          publishedAt:
            nextPublicationState === "published" &&
            existing.publicationState !== "published"
              ? now
              : undefined,
          ...(risk
            ? {
                auditStatus: auditStatusForRisk(risk.riskLevel),
                moderationRiskLevel: risk.riskLevel,
                moderationVisibility: moderationVisibilityForRisk(risk.riskLevel),
                moderationRiskScore: risk.riskScore,
                moderationReasonCodes: risk.reasonCodes,
                moderationRuleVersion: risk.ruleVersion,
                moderationEvaluatedAt: now,
                searchEligible: risk.searchEligible,
                recommendationEligible: risk.recommendationEligible,
              }
            : {}),
          updatedAt: now,
        })
        .where(
          and(
            eq(posts.id, id),
            isNull(posts.deletedAt),
          ),
        );
      if (nextPublicationState === "scheduled" && nextScheduledAt) {
        await tx
          .insert(postScheduleExecutions)
          .values({
            postId: id,
            dueAt: nextScheduledAt,
            idempotencyKey: `post-schedule:${id}:${nextScheduledAt.toISOString()}`,
          })
          .onConflictDoUpdate({
            target: postScheduleExecutions.postId,
            set: {
              dueAt: nextScheduledAt,
              idempotencyKey: `post-schedule:${id}:${nextScheduledAt.toISOString()}`,
              status: "pending",
              resultNote: "",
              executedAt: null,
              updatedAt: now,
            },
          });
      } else {
        await tx
          .update(postScheduleExecutions)
          .set({
            status: "cancelled",
            resultNote: "排期已由作者取消。",
            executedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(postScheduleExecutions.postId, id),
              eq(postScheduleExecutions.status, "pending"),
            ),
          );
      }
      if (mediaIds) {
        await tx.delete(postMedia).where(eq(postMedia.postId, id));
        if (mediaIds.length)
          await tx.insert(postMedia).values(
            mediaIds.map((mediaId, position) => ({ postId: id, mediaId, position })),
          );
      }
      if (risk) {
        await tx
          .insert(contentRiskEvaluations)
          .values({
            targetType: "post",
            targetId: id,
            contentRevision: risk.contentRevision,
            riskLevel: risk.riskLevel,
            riskScore: risk.riskScore,
            visibility: risk.visibility,
            reasonCodes: risk.reasonCodes,
            ruleVersion: risk.ruleVersion,
            evaluator: risk.algorithmVersion,
            materialEdit: true,
          })
          .onConflictDoNothing();
      }
      if (risk?.riskLevel === "MEDIUM") {
        await enqueueAutomatedReviewCase(tx, {
          targetType: "post",
          targetId: id,
          ownerId: viewer.user.id,
          title: input.title ?? existing.title,
          risk,
        });
      }
      if (buddyCriticalChange) {
        const participantRows = await tx
          .select({ participantId: workflowRecords.participantId })
          .from(workflowRecords)
          .where(and(
            eq(workflowRecords.entityType, "buddy"),
            eq(workflowRecords.entityId, id),
            eq(workflowRecords.stage, "joined"),
            eq(workflowRecords.status, "active"),
          ));
        const participantIds = [...new Set(
          participantRows
            .map((row) => row.participantId)
            .filter((participantId): participantId is string => Boolean(participantId)),
        )];
        if (participantIds.length) {
          const changeLabel = buddyCriticalChange === "time_and_place"
            ? "时间和集合地点"
            : buddyCriticalChange === "time"
              ? "活动时间"
              : "集合地点";
          await tx
            .insert(notifications)
            .values(participantIds.map((participantId) => ({
              recipientId: participantId,
              actorId: viewer.user.id,
              category: "workflow",
              eventKey: `buddy:critical-update:${id}:${now.getTime()}:${participantId}`,
              entityType: "post",
              entityId: id,
              title: `搭子的${changeLabel}已更新`,
              body: `${existing.title} · 请打开详情确认最新安排。`,
            })))
            .onConflictDoNothing();
        }
      }
    });
    if (mediaIds) {
      const retained = new Set(mediaIds);
      await cleanupUnreferencedMedia(
        previousMedia.map((item) => item.mediaId).filter((mediaId) => !retained.has(mediaId)),
      );
    }
    if (risk) await evaluateBadgesForUser(viewer.user.id, { allowDowngrade: true });
    return await findPost(id, viewer.user.id);
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const { id } = await params;
    const db = getDatabase();
    const [existing] = await db
      .select({
        id: posts.id,
        type: posts.type,
        authorId: posts.authorId,
        organizationId: posts.organizationId,
      })
      .from(posts)
      .where(
        and(
          eq(posts.id, id),
          isNull(posts.deletedAt),
        ),
      )
      .limit(1);
    let canDelete = existing?.authorId === viewer.user.id;
    if (!canDelete && existing?.organizationId) {
      const [membership] = await db
        .select({ role: organizationMembers.role })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, existing.organizationId),
            eq(organizationMembers.userId, viewer.user.id),
            inArray(organizationMembers.role, ["owner", "admin"]),
          ),
        )
        .limit(1);
      canDelete = Boolean(membership);
    }
    if (!existing || !canDelete)
      throw new ApiError(403, "forbidden", "只能删除自己发布的内容。");
    const { jobs, visibleMediaIds } = await db.transaction(async (tx) => {
      const deletedAt = new Date();
      await tx
        .update(posts)
        .set({ deletedAt, updatedAt: deletedAt })
        .where(eq(posts.id, id));
      // Collect child records only after locking the post, so a comment that
      // committed immediately before deletion is included in the cleanup.
      const [postAssets, commentAssets, postComments] = await Promise.all([
        tx.select({ mediaId: postMedia.mediaId, ownerId: mediaAssets.ownerId }).from(postMedia)
          .innerJoin(mediaAssets, eq(mediaAssets.id, postMedia.mediaId)).where(eq(postMedia.postId, id)),
        tx.select({ commentId: commentMedia.commentId, mediaId: commentMedia.mediaId, ownerId: mediaAssets.ownerId })
          .from(commentMedia).innerJoin(comments, eq(comments.id, commentMedia.commentId))
          .innerJoin(mediaAssets, eq(mediaAssets.id, commentMedia.mediaId))
          .where(eq(comments.postId, id)),
        tx.selectDistinct({ id: comments.id, authorId: comments.authorId }).from(comments).where(eq(comments.postId, id)),
      ]);
      await tx
        .update(comments)
        .set({ body: "", deletedAt, updatedAt: deletedAt })
        .where(eq(comments.postId, id));
      await tx.delete(postMedia).where(eq(postMedia.postId, id));
      if (commentAssets.length)
        await tx.delete(commentMedia).where(
          inArray(
            commentMedia.commentId,
            tx.select({ id: comments.id }).from(comments).where(eq(comments.postId, id)),
          ),
        );
      // 删除后立刻把指向这条帖子/它的评论的未结案件结掉；
      // 否则监控会把已不存在的内容当作待审积压（2026-11-21 的告警即由此而来）。
      await resolveCasesForRemovedTarget(tx, {
        targetType: "post",
        targetIds: [id],
        at: deletedAt,
      });
      if (postComments.length)
        await resolveCasesForRemovedTarget(tx, {
          targetType: "comment",
          targetIds: postComments.map((item) => item.id),
          at: deletedAt,
        });
      const revoked = await tx.update(circleContributionEvents).set({ revokedAt: deletedAt }).where(and(
        isNull(circleContributionEvents.revokedAt),
        or(
          and(eq(circleContributionEvents.entityType, "post"), eq(circleContributionEvents.entityId, id)),
          and(eq(circleContributionEvents.entityType, "comment"),
            sql`${circleContributionEvents.entityId} in (select ${comments.id}::text from ${comments} where ${comments.postId} = ${id})`),
        ),
      )).returning({ id: circleContributionEvents.id, userId: circleContributionEvents.userId });
      for (let offset = 0; offset < revoked.length; offset += 500)
        await tx.update(growthEvents).set({
          revokedAt: deletedAt, revokedReason: "关联帖子已删除",
        }).where(and(
          eq(growthEvents.sourceType, "circle_contribution"),
          inArray(growthEvents.sourceId, revoked.slice(offset, offset + 500).map(item => item.id)),
          isNull(growthEvents.revokedAt),
        ));
      const badgeUsers = [...new Set([
        existing.authorId, ...postComments.map(item => item.authorId), ...revoked.map(item => item.userId),
        ...(getCampusCapabilities(viewer.user).canGrowBadges ? [viewer.user.id] : []),
      ])];
      const keys: ContentReconciliationKey[] = [
        ...[...new Set([...postAssets, ...commentAssets].map(item => item.mediaId))].map(subjectId => ({ kind: "media" as const, subjectId })),
        ...badgeUsers.map(subjectId => ({ kind: "user" as const, subjectId })),
      ];
      await enqueueContentReconciliation(tx, keys);
      return {
        jobs: keys,
        visibleMediaIds: new Set([...postAssets, ...commentAssets]
          .filter(item => item.ownerId === viewer.user.id).map(item => item.mediaId)),
      };
    });
    const remaining = new Map(jobs.map(job => [`${job.kind}:${job.subjectId}`, job]));
    // Keep small deletions responsive; a scheduler handles the rest and any
    // failure after commit. No later operation can undo the deletion itself.
    for (const job of jobs.slice(0, 10)) {
      try {
        if (!(await processContentReconciliation(job)).pending) remaining.delete(`${job.kind}:${job.subjectId}`);
      } catch {
        // The durable record remains claimable (or its lease will expire).
      }
    }
    return {
      id,
      cleanupPending: [...remaining.values()]
        .filter(job => job.kind === "media" && visibleMediaIds.has(job.subjectId))
        .map(job => job.subjectId),
      reconciliationPending: remaining.size > 0,
    };
  });
}
