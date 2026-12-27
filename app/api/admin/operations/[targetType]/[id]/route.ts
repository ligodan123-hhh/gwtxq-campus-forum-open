import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { MODERATION_REASON_CODES } from "@/lib/moderation";

import {
  adminPostTypeLabel,
  type AdminOperationDetailViewModel,
  type AdminOperationItemViewModel,
} from "@/lib/management";
import { ApiError, withApi } from "@/lib/server/api-response";
import { resolveReportTarget } from "@/lib/server/data/reports";
import { getDatabase } from "@/lib/server/db/client";
import {
  identityClaims,
  circles,
  moderationActions,
  moderationCases,
  profiles,
  users,
} from "@/lib/server/db/schema";
import {
  toModerationActionViewModel,
} from "@/lib/server/moderation-service";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { reviewContent } from "@/lib/server/content-review";
import { loadModerationReviewContext } from "@/lib/server/moderation-review-context";
import {
  circleAvatarFromMap,
  loadCircleAvatarMap,
} from "@/lib/server/circle-avatar";

const targetSchema = z.enum([
  "post",
  "comment",
  "user",
  "circle",
  "organization",
]);

const reviewSchema = z.object({
  decision: z.enum(["approve", "limit", "remove"]),
  reasonCode: z.enum(MODERATION_REASON_CODES),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
});

function capabilityForTarget(targetType: z.infer<typeof targetSchema>) {
  if (targetType === "post" || targetType === "comment") {
    return "content.review" as const;
  }
  if (targetType === "user") return "user.read" as const;
  if (targetType === "circle") return "circle.archive" as const;
  return "organization.manage" as const;
}

export async function GET(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{ targetType: string; id: string }>;
  },
) {
  return withApi(async () => {
    const raw = await params;
    const targetType = targetSchema.parse(raw.targetType);
    const staff = await requirePlatformCapability(
      capabilityForTarget(targetType),
    );
    const target = await resolveReportTarget(
      staff.staffAccount.id,
      targetType,
      raw.id,
      { staffAccess: true },
    );
    const db = getDatabase();
    const [actionRows, caseRows] = await Promise.all([
      db
        .select()
        .from(moderationActions)
        .where(
          and(
            eq(moderationActions.targetType, targetType),
            eq(moderationActions.targetId, raw.id),
          ),
        )
        .orderBy(desc(moderationActions.createdAt)),
      db
        .select()
        .from(moderationCases)
        .where(
          and(
            eq(moderationCases.targetType, targetType),
            eq(moderationCases.targetId, raw.id),
          ),
        )
        .orderBy(desc(moderationCases.updatedAt)),
    ]);
    const actions = actionRows.map((row) =>
      toModerationActionViewModel(row),
    );
    const activeActions = actions.filter((action) => action.status === "active");
    const openCase =
      caseRows.find((item) =>
        ["open", "in_review"].includes(item.status),
      ) ?? caseRows[0] ?? null;
    const snapshot = target.snapshot ?? { title: target.title };
    let status = String(
      snapshot.auditStatus ??
        snapshot.status ??
        (snapshot.deletedAt ? "deleted" : "active"),
    );
    if (
      snapshot.deletedAt &&
      activeActions.some((action) => action.actionType === "content_remove")
    ) {
      status = "platform_removed";
    } else if (snapshot.deletedAt) {
      status = "author_deleted";
    } else if (
      activeActions.some((action) =>
        ["circle_freeze", "organization_freeze"].includes(action.actionType),
      )
    ) {
      status = "frozen";
    }
    let subtitle = String(
      snapshot.authorName ??
        snapshot.circleName ??
        snapshot.slug ??
        "",
    );
    let identityClaimRows: Array<{
      id: string;
      requestId: string;
      type: string;
      status: string;
      primary: boolean;
      expiresAt: string | null;
    }> = [];
    let adminControls: AdminOperationDetailViewModel["adminControls"];
    let userSummary: AdminOperationDetailViewModel["userSummary"];
    let avatarUrl: string | null = null;
    if (targetType === "circle") {
      const [circle] = await db
        .select({ avatarMediaId: circles.avatarMediaId })
        .from(circles)
        .where(eq(circles.id, raw.id))
        .limit(1);
      const avatarMap = await loadCircleAvatarMap([circle?.avatarMediaId]);
      avatarUrl =
        circleAvatarFromMap(circle?.avatarMediaId, avatarMap)?.publicUrl ?? null;
      status = String(snapshot.lifecycleStatus ?? status);
    }
    if (targetType === "user") {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, raw.id))
        .limit(1);
      if (!user) throw new ApiError(404, "not_found", "用户不存在。");
      subtitle = `@${user.handle} · ${user.emailVerified ? "邮箱已验证" : "邮箱未验证"}`;
      status = activeActions.length ? "restricted" : user.campusAccessStatus;
      const claims = await db
        .select({
          id: identityClaims.id,
          requestId: identityClaims.requestId,
          type: identityClaims.type,
          status: identityClaims.status,
          primary: identityClaims.primary,
          expiresAt: identityClaims.expiresAt,
        })
        .from(identityClaims)
        .where(eq(identityClaims.userId, raw.id));
      identityClaimRows = claims.map((claim) => ({
        ...claim,
        expiresAt: claim.expiresAt?.toISOString() ?? null,
      }));
      const platformAdmin = staff.staffAccount.role === "owner";
      adminControls = {
        canAdministerIdentity: platformAdmin,
        canManageStaffRoles: platformAdmin,
        canApplyMajorRestrictions: platformAdmin,
      };
      const [profile] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, raw.id))
        .limit(1);
      const [counts] = await db.execute(sql`
        select
          (select count(*) from posts where author_id = ${raw.id}::uuid and deleted_at is null)::int as posts,
          (select count(*) from comments where author_id = ${raw.id}::uuid and deleted_at is null)::int as comments,
          (select count(*) from circles where owner_id = ${raw.id}::uuid and lifecycle_status = 'active')::int as "circlesOwned",
          (select count(*) from circle_members where user_id = ${raw.id}::uuid)::int as "circleMemberships",
          (select count(*) from follows where followed_id = ${raw.id}::uuid)::int as followers,
          (select count(*) from follows where follower_id = ${raw.id}::uuid)::int as following,
          (select count(*) from sessions where user_id = ${raw.id}::uuid and expires_at > now())::int as "activeSessions",
          (select count(*) from user_badges where user_id = ${raw.id}::uuid and status = 'active')::int as "activeBadges"
      `) as unknown as Array<Record<string, number>>;
      userSummary = {
        email: user.email,
        handle: user.handle,
        createdAt: user.createdAt.toISOString(),
        lifecycleStatus: user.lifecycleStatus,
        emailVerified: user.emailVerified,
        campusAccessStatus: user.campusAccessStatus,
        profile: {
          nickname: profile?.nickname ?? target.title,
          college: profile?.college ?? "",
          major: profile?.major ?? null,
          year: profile?.year ?? "",
          bio: profile?.bio ?? "",
        },
        counts: {
          posts: Number(counts?.posts ?? 0),
          comments: Number(counts?.comments ?? 0),
          circlesOwned: Number(counts?.circlesOwned ?? 0),
          circleMemberships: Number(counts?.circleMemberships ?? 0),
          followers: Number(counts?.followers ?? 0),
          following: Number(counts?.following ?? 0),
          activeSessions: Number(counts?.activeSessions ?? 0),
          activeBadges: Number(counts?.activeBadges ?? 0),
        },
      };
    }
    const item: AdminOperationItemViewModel = {
      id: raw.id,
      targetType,
      title: target.title,
      subtitle,
      status,
      meta:
        typeof snapshot.type === "string"
          ? adminPostTypeLabel(snapshot.type)
          : String(snapshot.createdAt ?? ""),
      updatedAt:
        typeof snapshot.createdAt === "string" ? snapshot.createdAt : null,
      openCaseId:
        openCase && ["open", "in_review"].includes(openCase.status)
          ? openCase.id
          : null,
      activeActionTypes: activeActions.map((action) => action.actionType),
      avatarUrl,
      risk:
        (targetType === "post" || targetType === "comment") &&
        ["LOW", "MEDIUM", "HIGH"].includes(String(snapshot.riskLevel))
          ? {
              level: String(snapshot.riskLevel) as "LOW" | "MEDIUM" | "HIGH",
              score: Number(snapshot.riskScore ?? 0),
              reasonCodes: Array.isArray(snapshot.riskReasonCodes)
                ? snapshot.riskReasonCodes.map(String)
                : [],
              ruleVersion: Number(snapshot.ruleVersion ?? 1),
              visibility: ["public", "limited", "held", "removed"].includes(
                String(snapshot.moderationVisibility),
              )
                ? (String(snapshot.moderationVisibility) as
                    | "public"
                    | "limited"
                    | "held"
                    | "removed")
                : "public",
            }
          : undefined,
    };
    const response: AdminOperationDetailViewModel = {
      item,
      snapshot,
      activeActions: activeActions.map((action) => ({
        id: action.id,
        actionType: action.actionType,
        userMessage: action.userMessage,
        expiresAt: action.expiresAt,
        createdAt: action.createdAt,
      })),
      actionHistory: actions.map((action) => ({
        id: action.id,
        actionType: action.actionType,
        status: action.status,
        userMessage: action.userMessage,
        createdAt: action.createdAt,
      })),
      relatedCaseId: openCase?.id ?? null,
      reviewContext:
        targetType === "post" || targetType === "comment"
          ? await loadModerationReviewContext(targetType, raw.id)
          : undefined,
      identityClaims: identityClaimRows,
      adminControls,
      userSummary,
    };
    return response;
  });
}

export async function PATCH(
  request: Request,
  {
    params,
  }: {
    params: Promise<{ targetType: string; id: string }>;
  },
) {
  return withApi(async () => {
    const raw = await params;
    const parsedTarget = targetSchema.parse(raw.targetType);
    if (parsedTarget !== "post" && parsedTarget !== "comment") {
      throw new ApiError(400, "invalid_review_target", "该对象不支持内容审核。");
    }
    const input = reviewSchema.parse(await request.json());
    const capability =
      input.decision === "approve"
        ? "content.review"
        : input.decision === "limit"
          ? "content.hide"
          : "content.delete";
    const staff = await requirePlatformCapability(capability);
    return reviewContent({
      targetType: parsedTarget,
      targetId: raw.id,
      decision: input.decision,
      reasonCode: input.reasonCode,
      reason: input.reason,
      actorStaffId: staff.staffAccount.id,
      actorRole: staff.staffAccount.role,
      idempotencyKey: input.idempotencyKey,
    });
  });
}
