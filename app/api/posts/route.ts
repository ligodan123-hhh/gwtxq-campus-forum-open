import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { withApi, ApiError } from "@/lib/server/api-response";
import {
  auditStatusForRisk,
  enqueueAutomatedReviewCase,
  moderationVisibilityForRisk,
} from "@/lib/server/automated-moderation";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { evaluateBadgesForUser } from "@/lib/server/badge-engine";
import {
  createGrowthMutationFeedback,
  readGrowthScore,
} from "@/lib/server/growth-feedback";
import { requireCapability } from "@/lib/server/capability-policy";
import { getDatabase } from "@/lib/server/db/client";
import { isCampusAccessGranted } from "@/lib/server/official-accounts";
import { circleAllowsNewActivity } from "@/lib/server/circle-lifecycle";
import {
  circleMembers,
  circles,
  communityAccounts,
  contentRiskEvaluations,
  mediaAssets,
  notifications,
  postCoauthors,
  postMedia,
  postScheduleExecutions,
  posts,
} from "@/lib/server/db/schema";
import { type CapabilityKey } from "@/lib/campus-capabilities";
import { recordServerCircleContribution } from "@/lib/server/circle-governance";
import { recordFirstPostGrowth } from "@/lib/server/growth";
import { requireCampusPlaceForUsage } from "@/lib/server/campus-places";
import { normalizeCampusRealLifePost } from "@/lib/server/campus-real-life-posts";
import {
  resolveActingAccount,
  validateCoauthorAccounts,
} from "@/lib/server/community-accounts";
import { validateScheduledAt } from "@/lib/publishing";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import type { PlatformFeatureKey } from "@/lib/platform-features";
import { contentRiskUserMessage } from "@/lib/content-risk";
import { sanitizeMarketFeatureData } from "@/lib/market-pricing";

const createSchema = z.object({
  type: z.enum([
    "daily",
    "circle",
    "market",
    "errand",
    "skills",
    "buddy",
    "lost",
    "treehole",
  ]),
  title: z.string().trim().min(1).max(100),
  summary: z.string().trim().max(500).default(""),
  body: z.string().trim().max(20_000).default(""),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  circleId: z.string().uuid().nullable().optional(),
  actingAccountId: z.string().uuid().nullable().optional(),
  organizationId: z.string().uuid().nullable().optional(),
  mediaIds: z.array(z.string().uuid()).max(9).default([]),
  coverMediaId: z.string().uuid().nullable().optional(),
  campusPlaceId: z.string().uuid().nullable().optional(),
  visibility: z.enum(["public", "followers", "private"]).default("public"),
  commentPermission: z.enum(["everyone", "contacts", "off"]).default("everyone"),
  contentDisclosure: z
    .enum(["original", "repost", "ai_assisted", "ai_generated"])
    .default("original"),
  sourceNote: z.string().trim().max(500).default(""),
  locationLabel: z.string().trim().max(80).default(""),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  coauthorAccountIds: z.array(z.string().uuid()).max(3).default([]),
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
    .default({}),
  anonymous: z.boolean().default(false),
});

const publishFeatureByType: Partial<
  Record<z.infer<typeof createSchema>["type"], PlatformFeatureKey>
> = {
  market: "idleMarketplace",
  errand: "campusHelp",
  skills: "skillService",
  buddy: "buddy",
  treehole: "anonymous",
};

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("content.publish");
    const growthScoreBefore = await readGrowthScore(viewer.user.id);
    const input = createSchema.parse(await request.json());
    const featureData = sanitizeMarketFeatureData(input.type, input.featureData);
    const requiredFeatures = new Set<PlatformFeatureKey>();
    const typeFeature = publishFeatureByType[input.type];
    if (typeFeature) requiredFeatures.add(typeFeature);
    if (input.anonymous) requiredFeatures.add("anonymous");
    if (
      input.contentDisclosure === "ai_assisted" ||
      input.contentDisclosure === "ai_generated"
    )
      requiredFeatures.add("aiDisclosureUi");
    const unavailableFeatures = (
      await Promise.all(
        [...requiredFeatures].map(async (key) => ({
          key,
          enabled: await isPlatformFeatureEnabled(key),
        })),
      )
    ).filter((item) => !item.enabled);
    if (unavailableFeatures.length)
      throw new ApiError(
        409,
        "feature_unavailable",
        "该发布能力当前已暂停，请保留草稿并稍后再试。",
      );
    const db = getDatabase();
    await requireCapability(viewer, `${input.type}.publish` as CapabilityKey);
    const actingAccount = await resolveActingAccount({
      viewerId: viewer.user.id,
      actingAccountId: input.actingAccountId,
      organizationId: input.organizationId,
      capability: "publish",
    });
    const organizationId = actingAccount.organizationId;
    const schedule = validateScheduledAt({
      type: input.type,
      scheduledAt: input.scheduledAt,
    });
    if (!schedule.valid)
      throw new ApiError(400, schedule.code, schedule.message);
    const campusPlace = await requireCampusPlaceForUsage(
      input.campusPlaceId,
      input.type === "errand"
        ? "help"
        : input.type === "buddy"
          ? "meeting"
          : "any",
    );
    const campusRealLife = normalizeCampusRealLifePost({
      type: input.type,
      featureData,
      campusPlace,
      scheduledAt: schedule.date,
    });
    if (input.contentDisclosure === "repost" && !input.sourceNote)
      throw new ApiError(400, "source_required", "转载内容需要填写来源说明。");
    if (input.coverMediaId && !input.mediaIds.includes(input.coverMediaId))
      throw new ApiError(
        400,
        "cover_media_invalid",
        "封面必须来自本次发布的图片。",
      );
    const coauthorAccountIds = await validateCoauthorAccounts({
      viewerId: viewer.user.id,
      actingAccountId: actingAccount.id,
      accountIds: input.coauthorAccountIds,
    });

    if (input.type === "circle") {
      if (!input.circleId) {
        throw new ApiError(400, "circle_required", "请选择要发布到的圈子。");
      }
      const [circle] = await db
        .select({
          id: circles.id,
          ownerId: circles.ownerId,
          official: circles.official,
          lifecycleStatus: circles.lifecycleStatus,
          auditStatus: circles.auditStatus,
          visibility: circles.visibility,
        })
        .from(circles)
        .where(eq(circles.id, input.circleId))
        .limit(1);
      if (!circle) throw new ApiError(404, "circle_not_found", "圈子不存在或不可见。");
      if (!circleAllowsNewActivity(circle))
        throw new ApiError(409, "circle_archived", "圈子已关闭或暂不可发布内容。");
      if (circle.official) {
        throw new ApiError(400, "official_circle_type_required", "默认功能圈请使用对应的发布类型。");
      }
      const [membership] = await db
        .select({ role: circleMembers.role })
        .from(circleMembers)
        .where(and(eq(circleMembers.circleId, circle.id), eq(circleMembers.userId, viewer.user.id)))
        .limit(1);
      if (circle.ownerId !== viewer.user.id && !membership) {
        throw new ApiError(403, "circle_membership_required", "加入圈子后才能发布圈内内容。");
      }
    }

    const ownedMedia = input.mediaIds.length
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
    if (ownedMedia.length !== input.mediaIds.length) {
      throw new ApiError(
        403,
        "invalid_media",
        "图片不存在、尚未处理完成或不属于当前账号。",
      );
    }

    const resolvedLocationLabel =
      campusRealLife.locationLabel ||
      input.locationLabel ||
      campusPlace?.canonicalName ||
      "";
    const risk = await evaluateContentRiskWithActiveRules(
      {
        title: input.title,
        summary: input.summary,
        body: input.body,
        sourceNote: input.sourceNote,
        locationLabel: resolvedLocationLabel,
        tags: input.tags,
        mediaAuditStatuses: ownedMedia.map((item) => item.auditStatus),
      },
      { authorId: viewer.user.id, targetType: "post" },
    );
    if (risk.riskLevel === "HIGH")
      throw new ApiError(422, "content_blocked", contentRiskUserMessage("post"));

    const [post] = await db.transaction(async (tx) => {
      const created = await tx
        .insert(posts)
        .values({
          authorId: viewer.user.id,
          authorAccountId: actingAccount.id,
          organizationId,
          circleId: input.circleId ?? null,
          campusPlaceId: campusPlace?.id ?? null,
          type: input.type,
          title: input.title,
          summary: input.summary,
          body: input.body,
          tags: input.tags,
          visibility: input.visibility,
          publicationState: schedule.date ? "scheduled" : "published",
          scheduledAt: schedule.date,
          publishedAt: schedule.date ? null : new Date(),
          commentPermission: input.commentPermission,
          contentDisclosure: input.contentDisclosure,
          sourceNote: input.sourceNote,
          coverMediaId: input.coverMediaId ?? input.mediaIds[0] ?? null,
          locationLabel:
            resolvedLocationLabel,
          featureData: {
            ...campusRealLife.featureData,
            __hasExplicitTitle:
              featureData.__hasExplicitTitle ?? true,
            __presentation: input.mediaIds.length
              ? "media"
              : input.type === "daily" || input.type === "circle"
                ? "text"
                : "feature",
            __limitedAuthor:
              !isCampusAccessGranted(viewer.user, viewer.officialAccount),
          },
          anonymous: input.anonymous,
          auditStatus: auditStatusForRisk(risk.riskLevel),
          moderationRiskLevel: risk.riskLevel,
          moderationVisibility: moderationVisibilityForRisk(risk.riskLevel),
          moderationRiskScore: risk.riskScore,
          moderationReasonCodes: risk.reasonCodes,
          moderationRuleVersion: risk.ruleVersion,
          moderationEvaluatedAt: new Date(),
          searchEligible: risk.searchEligible,
          recommendationEligible: risk.recommendationEligible,
        })
        .returning();
      if (created[0]) {
        await tx.insert(contentRiskEvaluations).values({
          targetType: "post",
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
          targetType: "post",
          targetId: created[0].id,
          ownerId: viewer.user.id,
          title:
            input.title ||
            input.summary ||
            input.body.slice(0, 80),
          risk,
        });
      }
      if (created[0] && input.mediaIds.length) {
        await tx.insert(postMedia).values(
          input.mediaIds.map((mediaId, position) => ({
            postId: created[0].id,
            mediaId,
            position,
          })),
        );
      }
      if (created[0] && coauthorAccountIds.length) {
        await tx.insert(postCoauthors).values(
          coauthorAccountIds.map((accountId) => ({
            postId: created[0].id,
            accountId,
            invitedByUserId: viewer.user.id,
          })),
        );
        const invitees = await tx
          .select({
            accountId: communityAccounts.id,
            userId: communityAccounts.userId,
          })
          .from(communityAccounts)
          .where(inArray(communityAccounts.id, coauthorAccountIds));
        const recipients = invitees.filter(
          (item): item is typeof item & { userId: string } => Boolean(item.userId),
        );
        if (recipients.length)
          await tx
            .insert(notifications)
            .values(
              recipients.map((recipient) => ({
                recipientId: recipient.userId,
                actorId: viewer.user.id,
                category: "system" as const,
                eventKey: `coauthor-invitation:${created[0].id}:${recipient.accountId}`,
                entityType: "post",
                entityId: created[0].id,
                title: `${viewer.profile.nickname}邀请你共同创作`,
                body: input.title,
              })),
            )
            .onConflictDoNothing();
      }
      if (created[0] && schedule.date) {
        await tx.insert(postScheduleExecutions).values({
          postId: created[0].id,
          dueAt: schedule.date,
          idempotencyKey: `post-schedule:${created[0].id}:${schedule.date.toISOString()}`,
        });
      }
      return created;
    });
    if (
      post?.circleId &&
      input.type === "circle" &&
      post.auditStatus === "approved" &&
      post.publicationState === "published"
    ) {
      await recordServerCircleContribution({
        eventKey: `circle-post:${post.id}`,
        circleId: post.circleId,
        userId: viewer.user.id,
        type: "approved_post",
        entityType: "post",
        entityId: post.id,
      });
    }
    if (post?.publicationState === "published" && post.auditStatus === "approved")
      await recordFirstPostGrowth(viewer.user.id, post.id);
    const newlyUnlocked = await evaluateBadgesForUser(viewer.user.id);
    return post
      ? {
          ...post,
          growthFeedback: await createGrowthMutationFeedback({
            userId: viewer.user.id,
            scoreBefore: growthScoreBefore,
            newlyUnlocked,
            confirmation:
              post.publicationState !== "published"
                ? undefined
                : {
                    state: "IMMEDIATE",
                    action: "publish",
                    message: "发布成功，成长记录已更新。",
                  },
          }),
        }
      : post;
  });
}
