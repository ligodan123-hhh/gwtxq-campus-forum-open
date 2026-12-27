import { and, asc, count, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import type { Database, DatabaseTransaction } from "@/lib/server/db/client";
import {
  activities,
  activityEvents,
  activitySignups,
  activityUpdates,
  circleMembers,
  circles,
  mediaAssets,
  notifications,
  profiles,
  users,
} from "@/lib/server/db/schema";
import { notifyUserPush } from "@/lib/server/push/sender";
import { hasActiveOfficialDesignation } from "@/lib/server/official-accounts";

export const ACTIVITY_CATEGORIES = [
  "sports",
  "music",
  "study",
  "volunteer",
  "career",
  "social",
  "other",
] as const;

export const ACTIVITY_MODES = ["offline", "online", "hybrid"] as const;

export const ACTIVITY_VISIBILITIES = [
  "public",
  "campus_only",
  "circle_only",
] as const;

export const ACTIVITY_STATUSES = [
  "draft",
  "pending_review",
  "published",
  "rejected",
  "cancelled",
  "completed",
  "archived",
] as const;

export const ACTIVITY_SIGNUP_STATUSES = [
  "confirmed",
  "waitlisted",
  "cancelled",
  "checked_in",
  "no_show",
] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];
export type ActivityMode = (typeof ACTIVITY_MODES)[number];
export type ActivityVisibility = (typeof ACTIVITY_VISIBILITIES)[number];
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];
export type ActivitySignupStatus = (typeof ACTIVITY_SIGNUP_STATUSES)[number];

/**
 * 报名中 / 已截止 / 进行中 / 已结束都由时间派生，不落 status。
 * status 只表达审核与运营生命周期（草稿、待审、已发布、已取消…）。
 */
export type ActivityPhase =
  | "draft"
  | "pending_review"
  | "rejected"
  | "cancelled"
  | "archived"
  | "signup_open"
  | "signup_closed"
  | "ongoing"
  | "ended"
  | "completed";

export type ActivityRow = typeof activities.$inferSelect;
export type ActivitySignupRow = typeof activitySignups.$inferSelect;

/**
 * 谁在看活动。`visibility` 在 API 上是开放的（public / campus_only / circle_only），
 * 所以读接口必须真的按它过滤，而不能只看审核状态。
 */
export type ActivityViewerAccess = {
  viewerId: string | null;
  isStaff: boolean;
  isCampusMember: boolean;
  circleIds: string[];
};

export function anonymousActivityAccess(): ActivityViewerAccess {
  return { viewerId: null, isStaff: false, isCampusMember: false, circleIds: [] };
}

export function canViewActivity(
  activity: Pick<ActivityRow, "organizerUserId" | "visibility" | "circleId">,
  access: ActivityViewerAccess,
): boolean {
  if (access.isStaff) return true;
  if (access.viewerId && activity.organizerUserId === access.viewerId) return true;
  const visibility = activity.visibility ?? "public";
  if (visibility === "public") return true;
  if (!access.viewerId) return false;
  if (visibility === "campus_only") return access.isCampusMember;
  if (visibility === "circle_only") {
    return Boolean(activity.circleId && access.circleIds.includes(activity.circleId));
  }
  return false;
}

/** 列表查询里的可见性条件，和 `canViewActivity` 保持同一语义（避免分页被后置过滤打乱）。 */
function activityVisibilityCondition(access: ActivityViewerAccess) {
  const clauses = [eq(activities.visibility, "public")];
  if (access.isStaff) clauses.push(sql`true`);
  if (access.viewerId) {
    clauses.push(eq(activities.organizerUserId, access.viewerId));
    if (access.isCampusMember) clauses.push(eq(activities.visibility, "campus_only"));
    if (access.circleIds.length > 0) {
      clauses.push(
        and(
          eq(activities.visibility, "circle_only"),
          inArray(activities.circleId, access.circleIds),
        )!,
      );
    }
  }
  return or(...clauses)!;
}

export async function loadActivityViewerAccess(
  db: Database,
  viewerId: string | null,
  isStaff = false,
): Promise<ActivityViewerAccess> {
  if (!viewerId) return { ...anonymousActivityAccess(), isStaff };
  const [[user], memberships] = await Promise.all([
    db
      .select({ campusAccessStatus: users.campusAccessStatus })
      .from(users)
      .where(eq(users.id, viewerId))
      .limit(1),
    db
      .select({ circleId: circleMembers.circleId })
      .from(circleMembers)
      .where(eq(circleMembers.userId, viewerId)),
  ]);
  return {
    viewerId,
    isStaff,
    isCampusMember: user?.campusAccessStatus === "approved",
    circleIds: memberships.map((row) => row.circleId),
  };
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function resolveActivityPhase(
  activity: Pick<
    ActivityRow,
    "status" | "signupOpenAt" | "signupCloseAt" | "startAt" | "endAt"
  >,
  now: Date,
): ActivityPhase {
  if (
    activity.status === "draft" ||
    activity.status === "pending_review" ||
    activity.status === "rejected" ||
    activity.status === "cancelled" ||
    activity.status === "archived"
  ) {
    return activity.status;
  }
  if (activity.status === "completed" || now >= activity.endAt) {
    return "completed";
  }
  if (now >= activity.startAt) return "ongoing";
  if (now >= activity.signupCloseAt) return "signup_closed";
  if (now >= activity.signupOpenAt) return "signup_open";
  return "signup_closed";
}

export function isPubliclyVisible(activity: ActivityRow): boolean {
  return (
    activity.deletedAt === null &&
    activity.status !== "draft" &&
    activity.status !== "pending_review" &&
    activity.status !== "rejected" &&
    activity.status !== "archived"
  );
}

export type ActivityInput = {
  title: string;
  summary: string;
  body: string;
  category: ActivityCategory;
  mode: ActivityMode;
  locationName: string;
  locationDetail?: string | null;
  circleId?: string | null;
  coverMediaId?: string | null;
  startAt: Date;
  endAt: Date;
  signupOpenAt: Date;
  signupCloseAt: Date;
  capacity?: number | null;
  waitlistEnabled?: boolean;
  requireVerified?: boolean;
  visibility?: ActivityVisibility;
};

const MAX_WINDOW_DAYS = 180;

export function validateActivityInput(input: ActivityInput, now = new Date()): void {
  if (input.startAt.getTime() <= now.getTime()) {
    throw new ApiError(400, "invalid_activity_time", "活动开始时间需要晚于当前时间。");
  }
  if (input.endAt.getTime() <= input.startAt.getTime()) {
    throw new ApiError(400, "invalid_activity_time", "活动结束时间需要晚于开始时间。");
  }
  if (input.signupCloseAt.getTime() <= input.signupOpenAt.getTime()) {
    throw new ApiError(400, "invalid_activity_time", "报名截止时间需要晚于报名开始时间。");
  }
  if (input.signupCloseAt.getTime() > input.startAt.getTime()) {
    throw new ApiError(400, "invalid_activity_time", "报名截止时间不能晚于活动开始时间。");
  }
  if (input.endAt.getTime() - input.startAt.getTime() > MAX_WINDOW_DAYS * DAY) {
    throw new ApiError(400, "invalid_activity_time", "单个活动的时间跨度不能超过 180 天。");
  }
  if (input.capacity !== null && input.capacity !== undefined && input.capacity <= 0) {
    throw new ApiError(400, "invalid_activity_capacity", "名额需要大于 0。");
  }
  if (input.mode !== "online" && !input.locationName.trim()) {
    throw new ApiError(400, "invalid_activity_location", "线下活动需要填写地点。");
  }
  if (input.visibility === "circle_only" && !input.circleId) {
    throw new ApiError(400, "invalid_activity_circle", "圈子活动需要指定圈子。");
  }
}

async function requireApprovedCampusMember(
  db: Database,
  userId: string,
  purpose: "organize" | "signup" = "organize",
): Promise<void> {
  const [row] = await db
    .select({ campusAccessStatus: users.campusAccessStatus })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) throw new ApiError(404, "user_not_found", "账号不存在。");
  // 平台官方账号不参与在校生认证，直接放行（否则官方账号无法发起/报名活动）。
  if (
    row.campusAccessStatus !== "approved" &&
    !(await hasActiveOfficialDesignation(userId))
  ) {
    throw new ApiError(
      403,
      "campus_verification_required",
      purpose === "signup"
        ? "报名活动需要先完成在校身份认证。"
        : "发起活动需要先完成在校身份认证。",
    );
  }
}

/**
 * 活动可以关联圈子，但只能关联「自己已加入的、仍在运营的」圈子：
 * 否则任何人只要知道圈子 id，就能把活动塞进别人圈子的列表里（circle_only 时还会直接暴露给该圈成员）。
 */
async function requireActivityCircleAccess(
  db: Database,
  circleId: string,
  userId: string,
): Promise<void> {
  const [circle] = await db
    .select({ id: circles.id, lifecycleStatus: circles.lifecycleStatus })
    .from(circles)
    .where(eq(circles.id, circleId))
    .limit(1);
  if (!circle || circle.lifecycleStatus !== "active") {
    throw new ApiError(400, "invalid_activity_circle", "圈子不存在或已不再运营。");
  }
  const [membership] = await db
    .select({ userId: circleMembers.userId })
    .from(circleMembers)
    .where(and(eq(circleMembers.circleId, circleId), eq(circleMembers.userId, userId)))
    .limit(1);
  if (!membership) {
    throw new ApiError(
      403,
      "activity_circle_membership_required",
      "只能把活动关联到自己加入的圈子。",
    );
  }
}

async function recordActivityEvent(
  tx: DatabaseTransaction,
  input: {
    activityId: string;
    actorUserId?: string | null;
    type:
      | "created"
      | "submitted"
      | "approved"
      | "rejected"
      | "signup"
      | "waitlisted"
      | "promoted"
      | "cancelled"
      | "checked_in"
      | "no_show"
      | "completed"
      | "updated";
    payload?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(activityEvents).values({
    activityId: input.activityId,
    actorUserId: input.actorUserId ?? null,
    type: input.type,
    payload: input.payload ?? {},
  });
}

async function notifyActivity(
  tx: DatabaseTransaction,
  input: {
    recipientId: string;
    actorId?: string | null;
    eventKey: string;
    entityId: string;
    title: string;
    body: string;
  },
): Promise<void> {
  await tx
    .insert(notifications)
    .values({
      recipientId: input.recipientId,
      actorId: input.actorId ?? null,
      category: "activity",
      eventKey: input.eventKey,
      entityType: "activity",
      entityId: input.entityId,
      title: input.title,
      body: input.body,
    })
    .onConflictDoNothing();
}

export async function createActivity(
  db: Database,
  input: ActivityInput & { organizerUserId: string; submit?: boolean },
  now = new Date(),
): Promise<ActivityRow> {
  await requireApprovedCampusMember(db, input.organizerUserId);
  validateActivityInput(input, now);
  if (input.circleId) {
    await requireActivityCircleAccess(db, input.circleId, input.organizerUserId);
  }

  const risk = await evaluateContentRiskWithActiveRules(
    { title: input.title, body: `${input.summary}\n${input.body}` },
    { authorId: input.organizerUserId, targetType: "post" },
  );
  if (risk.riskLevel === "HIGH") {
    throw new ApiError(
      422,
      "content_blocked",
      "这段活动内容暂时无法发布。请检查是否包含高风险交易、违法服务或诱导性联系方式，调整后再试。",
    );
  }

  const status: ActivityStatus = input.submit ? "pending_review" : "draft";

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(activities)
      .values({
        organizerUserId: input.organizerUserId,
        circleId: input.circleId ?? null,
        title: input.title.trim(),
        summary: input.summary.trim(),
        body: input.body,
        coverMediaId: input.coverMediaId ?? null,
        category: input.category,
        mode: input.mode,
        locationName: input.locationName.trim(),
        locationDetail: input.locationDetail?.trim() || null,
        startAt: input.startAt,
        endAt: input.endAt,
        signupOpenAt: input.signupOpenAt,
        signupCloseAt: input.signupCloseAt,
        capacity: input.capacity ?? null,
        waitlistEnabled: input.waitlistEnabled ?? true,
        requireVerified: input.requireVerified ?? true,
        visibility: input.visibility ?? "public",
        status,
        auditStatus: status === "pending_review" ? "pending" : "approved",
        riskLevel: risk.riskLevel,
        riskScore: risk.riskScore,
        riskReasonCodes: risk.reasonCodes,
        riskRuleVersion: risk.ruleVersion,
        riskEvaluatedAt: now,
      })
      .returning();
    await recordActivityEvent(tx, {
      activityId: created.id,
      actorUserId: created.organizerUserId,
      type: "created",
    });
    if (status === "pending_review") {
      await recordActivityEvent(tx, {
        activityId: created.id,
        actorUserId: created.organizerUserId,
        type: "submitted",
        payload: { riskLevel: risk.riskLevel, riskScore: risk.riskScore },
      });
    }
    return created;
  });
}

async function loadOwnedActivity(
  db: Database,
  activityId: string,
  organizerUserId: string,
): Promise<ActivityRow> {
  const [activity] = await db
    .select()
    .from(activities)
    .where(and(eq(activities.id, activityId), isNull(activities.deletedAt)))
    .limit(1);
  if (!activity) throw new ApiError(404, "activity_not_found", "活动不存在。");
  if (activity.organizerUserId !== organizerUserId) {
    throw new ApiError(403, "activity_not_owner", "只有发起人可以修改这个活动。");
  }
  return activity;
}

export async function updateActivity(
  db: Database,
  input: { activityId: string; organizerUserId: string; patch: Partial<ActivityInput>; submit?: boolean },
  now = new Date(),
): Promise<ActivityRow> {
  const existing = await loadOwnedActivity(db, input.activityId, input.organizerUserId);
  if (existing.status === "cancelled" || existing.status === "completed") {
    throw new ApiError(409, "activity_not_editable", "已取消或已完成的活动不能再修改。");
  }
  if (now.getTime() >= existing.startAt.getTime()) {
    throw new ApiError(409, "activity_not_editable", "活动开始后不能再修改内容。");
  }

  const merged: ActivityInput = {
    title: input.patch.title ?? existing.title,
    summary: input.patch.summary ?? existing.summary,
    body: input.patch.body ?? existing.body,
    category: input.patch.category ?? (existing.category as ActivityCategory),
    mode: input.patch.mode ?? (existing.mode as ActivityMode),
    locationName: input.patch.locationName ?? existing.locationName,
    locationDetail: input.patch.locationDetail ?? existing.locationDetail,
    circleId: input.patch.circleId ?? existing.circleId,
    coverMediaId: input.patch.coverMediaId ?? existing.coverMediaId,
    startAt: input.patch.startAt ?? existing.startAt,
    endAt: input.patch.endAt ?? existing.endAt,
    signupOpenAt: input.patch.signupOpenAt ?? existing.signupOpenAt,
    signupCloseAt: input.patch.signupCloseAt ?? existing.signupCloseAt,
    capacity: input.patch.capacity ?? existing.capacity,
    waitlistEnabled: input.patch.waitlistEnabled ?? existing.waitlistEnabled,
    requireVerified: input.patch.requireVerified ?? existing.requireVerified,
    visibility: input.patch.visibility ?? (existing.visibility as ActivityVisibility),
  };
  validateActivityInput(merged, now);
  if (merged.circleId) {
    await requireActivityCircleAccess(db, merged.circleId, input.organizerUserId);
  }

  const risk = await evaluateContentRiskWithActiveRules(
    { title: merged.title, body: `${merged.summary}\n${merged.body}` },
    { authorId: input.organizerUserId, targetType: "post", excludeTargetId: existing.id },
  );
  if (risk.riskLevel === "HIGH") {
    throw new ApiError(422, "content_blocked", "这段活动内容暂时无法发布。请调整后再试。");
  }

  const shouldResubmit =
    existing.status === "published" ||
    existing.status === "pending_review" ||
    existing.status === "rejected";
  const nextStatus: ActivityStatus = input.submit === false
    ? existing.status
    : shouldResubmit
      ? "pending_review"
      : existing.status;

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(activities)
      .set({
        ...merged,
        title: merged.title.trim(),
        summary: merged.summary.trim(),
        locationName: merged.locationName.trim(),
        locationDetail: merged.locationDetail?.trim() || null,
        status: nextStatus,
        auditStatus: nextStatus === "pending_review" ? "pending" : "approved",
        riskLevel: risk.riskLevel,
        riskScore: risk.riskScore,
        riskReasonCodes: risk.reasonCodes,
        riskRuleVersion: risk.ruleVersion,
        riskEvaluatedAt: now,
        version: sql`${activities.version} + 1`,
        updatedAt: now,
      })
      .where(eq(activities.id, existing.id))
      .returning();
    await recordActivityEvent(tx, {
      activityId: existing.id,
      actorUserId: input.organizerUserId,
      type: nextStatus === "pending_review" ? "submitted" : "updated",
      payload: { resubmitted: nextStatus !== existing.status },
    });
    return updated;
  });
}

export async function submitActivity(
  db: Database,
  input: { activityId: string; organizerUserId: string },
): Promise<ActivityRow> {
  const existing = await loadOwnedActivity(db, input.activityId, input.organizerUserId);
  if (existing.status === "pending_review") return existing;
  if (existing.status !== "draft" && existing.status !== "rejected") {
    throw new ApiError(409, "activity_not_submittable", "只有草稿或被驳回的活动可以提交审核。");
  }
  if (existing.riskLevel === "HIGH") {
    throw new ApiError(422, "content_blocked", "这段活动内容暂时无法发布。请调整后再试。");
  }
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(activities)
      .set({
        status: "pending_review",
        auditStatus: "pending",
        version: sql`${activities.version} + 1`,
      })
      .where(eq(activities.id, existing.id))
      .returning();
    await recordActivityEvent(tx, {
      activityId: existing.id,
      actorUserId: input.organizerUserId,
      type: "submitted",
    });
    return updated;
  });
}

export async function reviewActivity(
  db: Database,
  input: {
    activityId: string;
    staffId: string;
    decision: "approve" | "reject";
    reason?: string;
  },
  now = new Date(),
): Promise<ActivityRow> {
  const [existing] = await db
    .select()
    .from(activities)
    .where(and(eq(activities.id, input.activityId), isNull(activities.deletedAt)))
    .limit(1);
  if (!existing) throw new ApiError(404, "activity_not_found", "活动不存在。");
  if (existing.status !== "pending_review") {
    throw new ApiError(409, "activity_not_pending", "这个活动不在待审核状态。");
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(activities)
      .set({
        status: input.decision === "approve" ? "published" : "rejected",
        auditStatus: input.decision === "approve" ? "approved" : "rejected",
        reviewedByStaffId: input.staffId,
        reviewedAt: now,
        version: sql`${activities.version} + 1`,
      })
      .where(eq(activities.id, existing.id))
      .returning();
    await recordActivityEvent(tx, {
      activityId: existing.id,
      type: input.decision === "approve" ? "approved" : "rejected",
      payload: {
        staffId: input.staffId,
        reason: input.reason ?? "",
      },
    });
    await notifyActivity(tx, {
      recipientId: existing.organizerUserId,
      eventKey: `activity-review:${existing.id}:${updated.version}`,
      entityId: existing.id,
      title: input.decision === "approve" ? "活动已通过审核" : "活动未通过审核",
      body:
        input.decision === "approve"
          ? `「${existing.title}」已经发布，可以开始报名了。`
          : `「${existing.title}」未通过审核${input.reason ? `：${input.reason}` : "。"}`,
    });
    return updated;
  });
}

export async function cancelActivity(
  db: Database,
  input: { activityId: string; actorUserId: string; reason: string },
  now = new Date(),
): Promise<ActivityRow> {
  const [existing] = await db
    .select()
    .from(activities)
    .where(and(eq(activities.id, input.activityId), isNull(activities.deletedAt)))
    .limit(1);
  if (!existing) throw new ApiError(404, "activity_not_found", "活动不存在。");
  if (existing.organizerUserId !== input.actorUserId) {
    throw new ApiError(403, "activity_not_owner", "只有发起人可以取消活动。");
  }
  if (existing.status === "cancelled" || existing.status === "completed") {
    return existing;
  }

  return db.transaction(async (tx) => {
    const signups = await tx
      .select({ userId: activitySignups.userId, status: activitySignups.status })
      .from(activitySignups)
      .where(
        and(
          eq(activitySignups.activityId, existing.id),
          inArray(activitySignups.status, ["confirmed", "waitlisted", "checked_in"]),
        ),
      );
    const [updated] = await tx
      .update(activities)
      .set({
        status: "cancelled",
        cancelReason: input.reason.trim().slice(0, 200),
        version: sql`${activities.version} + 1`,
      })
      .where(eq(activities.id, existing.id))
      .returning();
    await tx
      .update(activitySignups)
      .set({ status: "cancelled", cancelledAt: now })
      .where(
        and(
          eq(activitySignups.activityId, existing.id),
          inArray(activitySignups.status, [
            "confirmed",
            "waitlisted",
            "checked_in",
          ]),
        ),
      );
    await recordActivityEvent(tx, {
      activityId: existing.id,
      actorUserId: input.actorUserId,
      type: "cancelled",
      payload: { reason: input.reason, notified: signups.length },
    });
    await Promise.all(
      signups.map((signup) =>
        notifyActivity(tx, {
          recipientId: signup.userId,
          actorId: input.actorUserId,
          eventKey: `activity-cancel:${existing.id}`,
          entityId: existing.id,
          title: "活动已取消",
          body: `你报名的「${existing.title}」已由发起人取消${input.reason ? `：${input.reason}` : "。"}`,
        }),
      ),
    );
    return updated;
  });
}

export async function completeActivity(
  db: Database,
  input: { activityId: string; actorUserId: string },
  now = new Date(),
): Promise<ActivityRow> {
  const [existing] = await db
    .select()
    .from(activities)
    .where(eq(activities.id, input.activityId))
    .limit(1);
  if (!existing) throw new ApiError(404, "activity_not_found", "活动不存在。");
  if (existing.organizerUserId !== input.actorUserId) {
    throw new ApiError(403, "activity_not_owner", "只有发起人可以结束活动。");
  }
  if (existing.status !== "published" || now.getTime() < existing.endAt.getTime()) {
    throw new ApiError(409, "activity_not_completable", "活动结束后才能标记完成。");
  }
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(activities)
      .set({
        status: "completed",
        version: sql`${activities.version} + 1`,
      })
      .where(eq(activities.id, existing.id))
      .returning();
    await recordActivityEvent(tx, {
      activityId: existing.id,
      actorUserId: input.actorUserId,
      type: "completed",
    });
    return updated;
  });
}

export type ActivityListFilter = "upcoming" | "mine" | "organized";

export async function listActivities(
  db: Database,
  input: {
    access: ActivityViewerAccess;
    filter?: ActivityListFilter;
    category?: ActivityCategory;
    limit?: number;
    cursor?: Date | null;
    now?: Date;
  },
): Promise<{ items: Array<ActivityRow & { signupCount: number; viewerStatus: ActivitySignupStatus | null }>; nextCursor: string | null }> {
  const now = input.now ?? new Date();
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);
  const filter = input.filter ?? "upcoming";
  const viewerId = input.access.viewerId;

  const conditions = [isNull(activities.deletedAt)];
  if (filter === "organized") {
    if (!viewerId) throw new ApiError(401, "unauthorized", "请先登录。");
    conditions.push(eq(activities.organizerUserId, viewerId));
  } else if (filter === "mine") {
    if (!viewerId) throw new ApiError(401, "unauthorized", "请先登录。");
    const joined = await db
      .select({ activityId: activitySignups.activityId })
      .from(activitySignups)
      .where(
        and(
          eq(activitySignups.userId, viewerId),
          inArray(activitySignups.status, ["confirmed", "waitlisted", "checked_in"]),
        ),
      );
    const ids = joined.map((row) => row.activityId);
    if (ids.length === 0) return { items: [], nextCursor: null };
    conditions.push(inArray(activities.id, ids));
  } else {
    // 公开列表只展示已发布/已完成，并且要按 visibility 过滤：
    // circle_only 只给圈子成员、campus_only 只给已认证在校生。
    conditions.push(inArray(activities.status, ["published", "completed"]));
    conditions.push(activityVisibilityCondition(input.access));
  }

  if (filter !== "organized") {
    if (filter === "upcoming") {
      conditions.push(gt(activities.endAt, now));
    }
  }
  if (input.category) conditions.push(eq(activities.category, input.category));
  if (input.cursor) {
    conditions.push(
      filter === "organized"
        ? lt(activities.createdAt, input.cursor)
        : gt(activities.startAt, input.cursor),
    );
  }

  const rows = await db
    .select()
    .from(activities)
    .where(and(...conditions))
    .orderBy(
      filter === "organized" ? desc(activities.createdAt) : asc(activities.startAt),
    )
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const nextCursor = rows.length > limit
    ? (filter === "organized" ? page[page.length - 1].createdAt : page[page.length - 1].startAt).toISOString()
    : null;

  const counts = page.length
    ? await db
        .select({
          activityId: activitySignups.activityId,
          total: count(),
        })
        .from(activitySignups)
        .where(
          and(
            inArray(activitySignups.activityId, page.map((row) => row.id)),
            inArray(activitySignups.status, ["confirmed", "checked_in"]),
          ),
        )
        .groupBy(activitySignups.activityId)
    : [];
  const countMap = new Map(counts.map((row) => [row.activityId, Number(row.total)]));

  const viewerMap = new Map<string, ActivitySignupStatus>();
  if (viewerId && page.length) {
    const mine = await db
      .select({ activityId: activitySignups.activityId, status: activitySignups.status })
      .from(activitySignups)
      .where(
        and(
          eq(activitySignups.userId, viewerId),
          inArray(activitySignups.activityId, page.map((row) => row.id)),
          inArray(activitySignups.status, ["confirmed", "waitlisted", "checked_in"]),
        ),
      );
    for (const row of mine) viewerMap.set(row.activityId, row.status);
  }

  return {
    items: page.map((row) => ({
      ...row,
      signupCount: countMap.get(row.id) ?? 0,
      viewerStatus: viewerMap.get(row.id) ?? null,
    })),
    nextCursor,
  };
}

export type ActivityDetail = {
  activity: ActivityRow;
  organizer: { userId: string; nickname: string; handle: string } | null;
  signupCount: number;
  waitlistCount: number;
  viewerSignup: ActivitySignupRow | null;
  canManage: boolean;
  canSignup: boolean;
  updates: Array<typeof activityUpdates.$inferSelect>;
  locationDetail: string | null;
  phase: ActivityPhase;
};

export async function getActivityDetail(
  db: Database,
  input: { activityId: string; access: ActivityViewerAccess },
  now = new Date(),
): Promise<ActivityDetail> {
  const [row] = await db
    .select()
    .from(activities)
    .where(and(eq(activities.id, input.activityId), isNull(activities.deletedAt)))
    .limit(1);
  if (!row) throw new ApiError(404, "activity_not_found", "活动不存在。");

  const canManage =
    input.access.viewerId === row.organizerUserId || Boolean(input.access.isStaff);
  if (!canManage && (!isPubliclyVisible(row) || !canViewActivity(row, input.access))) {
    throw new ApiError(404, "activity_not_found", "活动不存在。");
  }

  const [organizer] = await db
    .select({
      userId: users.id,
      handle: users.handle,
      nickname: profiles.nickname,
    })
    .from(users)
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(eq(users.id, row.organizerUserId))
    .limit(1);

  const [agg] = await db
    .select({
      confirmed: sql<number>`count(*) filter (where ${activitySignups.status} in ('confirmed','checked_in'))`,
      waitlisted: sql<number>`count(*) filter (where ${activitySignups.status} = 'waitlisted')`,
    })
    .from(activitySignups)
    .where(eq(activitySignups.activityId, row.id));

  let viewerSignup: ActivitySignupRow | null = null;
  if (input.access.viewerId) {
    const [signup] = await db
      .select()
      .from(activitySignups)
      .where(
        and(
          eq(activitySignups.activityId, row.id),
          eq(activitySignups.userId, input.access.viewerId),
          inArray(activitySignups.status, [
            "confirmed",
            "waitlisted",
            "cancelled",
            "checked_in",
            "no_show",
          ]),
        ),
      )
      .orderBy(desc(activitySignups.createdAt))
      .limit(1);
    viewerSignup = signup ?? null;
  }

  const updates = await db
    .select()
    .from(activityUpdates)
    .where(eq(activityUpdates.activityId, row.id))
    .orderBy(desc(activityUpdates.createdAt))
    .limit(20);

  const phase = resolveActivityPhase(row, now);
  const hasSeat =
    row.capacity === null || Number(agg?.confirmed ?? 0) < row.capacity;
  const canSignup =
    row.status === "published" &&
    phase === "signup_open" &&
    (!viewerSignup ||
      viewerSignup.status === "cancelled" ||
      viewerSignup.status === "no_show") &&
    (hasSeat || row.waitlistEnabled);

  const confirmedViewer =
    canManage ||
    viewerSignup?.status === "confirmed" ||
    viewerSignup?.status === "checked_in";

  return {
    activity: row,
    organizer: organizer
      ? {
          userId: organizer.userId,
          nickname: organizer.nickname ?? "同学",
          handle: organizer.handle,
        }
      : null,
    signupCount: Number(agg?.confirmed ?? 0),
    waitlistCount: Number(agg?.waitlisted ?? 0),
    viewerSignup,
    canManage,
    canSignup,
    updates,
    locationDetail: confirmedViewer ? row.locationDetail : null,
    phase,
  };
}

async function promoteNextWaitlisted(
  tx: DatabaseTransaction,
  activityId: string,
  now: Date,
): Promise<ActivitySignupRow | null> {
  const [next] = await tx
    .select()
    .from(activitySignups)
    .where(
      and(
        eq(activitySignups.activityId, activityId),
        eq(activitySignups.status, "waitlisted"),
      ),
    )
    .orderBy(asc(activitySignups.waitlistPosition), asc(activitySignups.createdAt))
    .limit(1);
  if (!next) return null;
  const [promoted] = await tx
    .update(activitySignups)
    .set({
      status: "confirmed",
      confirmedAt: now,
      waitlistPosition: null,
      version: sql`${activitySignups.version} + 1`,
    })
    .where(eq(activitySignups.id, next.id))
    .returning();
  await recordActivityEvent(tx, {
    activityId,
    actorUserId: promoted.userId,
    type: "promoted",
  });
  return promoted;
}

export async function signupForActivity(
  db: Database,
  input: { activityId: string; userId: string; note?: string | null; idempotencyKey?: string | null },
  now = new Date(),
): Promise<{ signup: ActivitySignupRow; promoted: ActivitySignupRow | null }> {
  return db.transaction(async (tx) => {
    const [activity] = await tx
      .select()
      .from(activities)
      .where(and(eq(activities.id, input.activityId), isNull(activities.deletedAt)))
      .for("update")
      .limit(1);
    if (!activity) throw new ApiError(404, "activity_not_found", "活动不存在。");
    if (activity.status !== "published") {
      throw new ApiError(409, "activity_not_open", "活动还没有开放报名。");
    }
    if (now >= activity.signupCloseAt) {
      throw new ApiError(409, "signup_closed", "报名已经截止。");
    }
    if (now < activity.signupOpenAt) {
      throw new ApiError(409, "signup_not_open", "报名还没开始。");
    }
    if (activity.organizerUserId === input.userId) {
      throw new ApiError(409, "organizer_cannot_signup", "发起人不需要报名。");
    }
    if (activity.requireVerified) {
      await requireApprovedCampusMember(db, input.userId, "signup");
    }

    const [existing] = await tx
      .select()
      .from(activitySignups)
      .where(
        and(
          eq(activitySignups.activityId, activity.id),
          eq(activitySignups.userId, input.userId),
          inArray(activitySignups.status, ["confirmed", "waitlisted", "checked_in"]),
        ),
      )
      .limit(1);
    if (existing) {
      // 同一个 idempotencyKey 的重试视为同一次报名意图：网络失败后客户端会带同一个键
      // 重试，这里返回已有报名而不是 409，避免“其实报名成功却提示失败”。
      if (input.idempotencyKey && existing.idempotencyKey === input.idempotencyKey) {
        return { signup: existing, promoted: null };
      }
      throw new ApiError(409, "already_signed_up", "你已经报名这个活动了。");
    }

    const [agg] = await tx
      .select({
        confirmed: sql<number>`count(*) filter (where ${activitySignups.status} in ('confirmed','checked_in'))`,
        waitlisted: sql<number>`count(*) filter (where ${activitySignups.status} = 'waitlisted')`,
      })
      .from(activitySignups)
      .where(eq(activitySignups.activityId, activity.id));

    const hasSeat = activity.capacity === null || Number(agg?.confirmed ?? 0) < activity.capacity;
    if (!hasSeat && !activity.waitlistEnabled) {
      throw new ApiError(409, "activity_full", "名额已满。");
    }

    const status: ActivitySignupStatus = hasSeat ? "confirmed" : "waitlisted";
    const [created] = await tx
      .insert(activitySignups)
      .values({
        activityId: activity.id,
        userId: input.userId,
        status,
        note: input.note?.trim().slice(0, 200) || null,
        waitlistPosition: hasSeat ? null : Number(agg?.waitlisted ?? 0) + 1,
        idempotencyKey: input.idempotencyKey ?? null,
        confirmedAt: hasSeat ? now : null,
      })
      .onConflictDoNothing()
      .returning();
    if (!created) {
      // 并发重试：唯一索引拦下第二条写入，回查已有报名按幂等返回。
      const [raced] = await tx
        .select()
        .from(activitySignups)
        .where(
          and(
            eq(activitySignups.activityId, activity.id),
            eq(activitySignups.userId, input.userId),
            inArray(activitySignups.status, ["confirmed", "waitlisted", "checked_in"]),
          ),
        )
        .limit(1);
      if (raced) return { signup: raced, promoted: null };
      throw new ApiError(409, "already_signed_up", "你已经报名这个活动了。");
    }

    await recordActivityEvent(tx, {
      activityId: activity.id,
      actorUserId: input.userId,
      type: hasSeat ? "signup" : "waitlisted",
      payload: { hasSeat },
    });
    await notifyActivity(tx, {
      recipientId: activity.organizerUserId,
      actorId: input.userId,
      eventKey: `activity-signup:${created.id}`,
      entityId: activity.id,
      title: hasSeat ? "有人报名了你的活动" : "有人加入候补",
      body: `「${activity.title}」${hasSeat ? "新增 1 位报名者。" : "新增 1 位候补。"}`,
    });

    return { signup: created, promoted: null };
  });
}

export async function cancelSignup(
  db: Database,
  input: { activityId: string; userId: string },
  now = new Date(),
): Promise<{ signup: ActivitySignupRow | null; promoted: ActivitySignupRow | null }> {
  return db.transaction(async (tx) => {
    const [activity] = await tx
      .select()
      .from(activities)
      .where(eq(activities.id, input.activityId))
      .for("update")
      .limit(1);
    if (!activity) throw new ApiError(404, "activity_not_found", "活动不存在。");

    const [signup] = await tx
      .select()
      .from(activitySignups)
      .where(
        and(
          eq(activitySignups.activityId, activity.id),
          eq(activitySignups.userId, input.userId),
          inArray(activitySignups.status, ["confirmed", "waitlisted"]),
        ),
      )
      .limit(1);
    if (!signup) {
      throw new ApiError(409, "signup_not_found", "你还没有报名这个活动。");
    }

    const [cancelled] = await tx
      .update(activitySignups)
      .set({
        status: "cancelled",
        cancelledAt: now,
        version: sql`${activitySignups.version} + 1`,
      })
      .where(eq(activitySignups.id, signup.id))
      .returning();
    await recordActivityEvent(tx, {
      activityId: activity.id,
      actorUserId: input.userId,
      type: "cancelled",
    });
    await notifyActivity(tx, {
      recipientId: activity.organizerUserId,
      actorId: input.userId,
      eventKey: `activity-signup-cancel:${signup.id}`,
      entityId: activity.id,
      title: "有人取消了报名",
      body: `「${activity.title}」有 1 位${signup.status === "waitlisted" ? "候补" : "报名者"}取消了。`,
    });

    let promoted: ActivitySignupRow | null = null;
    if (signup.status === "confirmed") {
      promoted = await promoteNextWaitlisted(tx, activity.id, now);
      if (promoted) {
        await notifyActivity(tx, {
          recipientId: promoted.userId,
          eventKey: `activity-promoted:${promoted.id}`,
          entityId: activity.id,
          title: "你已候补转正",
          body: `「${activity.title}」有空位了，你的报名已自动确认。`,
        });
      }
    }

    return { signup: cancelled, promoted };
  });
}

export async function checkInActivity(
  db: Database,
  input: { activityId: string; actorUserId: string; targetUserId: string; isStaff?: boolean },
  now = new Date(),
): Promise<ActivitySignupRow> {
  const [activity] = await db
    .select()
    .from(activities)
    .where(eq(activities.id, input.activityId))
    .limit(1);
  if (!activity) throw new ApiError(404, "activity_not_found", "活动不存在。");
  if (activity.organizerUserId !== input.actorUserId && !input.isStaff) {
    throw new ApiError(403, "activity_not_owner", "只有发起人可以核销签到。");
  }

  return db.transaction(async (tx) => {
    const [signup] = await tx
      .select()
      .from(activitySignups)
      .where(
        and(
          eq(activitySignups.activityId, activity.id),
          eq(activitySignups.userId, input.targetUserId),
        ),
      )
      .orderBy(desc(activitySignups.createdAt))
      .limit(1);
    if (!signup) throw new ApiError(404, "signup_not_found", "没有找到这个报名记录。");
    if (signup.status === "checked_in") return signup;
    if (signup.status !== "confirmed") {
      throw new ApiError(409, "signup_not_confirmed", "只有已确认的报名可以核销。");
    }
    const [updated] = await tx
      .update(activitySignups)
      .set({
        status: "checked_in",
        checkedInAt: now,
        checkedInByUserId: input.actorUserId,
        version: sql`${activitySignups.version} + 1`,
      })
      .where(eq(activitySignups.id, signup.id))
      .returning();
    await recordActivityEvent(tx, {
      activityId: activity.id,
      actorUserId: input.actorUserId,
      type: "checked_in",
      payload: { targetUserId: input.targetUserId },
    });
    return updated;
  });
}

export async function addActivityUpdate(
  db: Database,
  input: { activityId: string; actorUserId: string; body: string; kind?: "change" | "reminder" | "cancel" | "recap" },
  now = new Date(),
): Promise<typeof activityUpdates.$inferSelect> {
  const [activity] = await db
    .select()
    .from(activities)
    .where(eq(activities.id, input.activityId))
    .limit(1);
  if (!activity) throw new ApiError(404, "activity_not_found", "活动不存在。");
  const isOrganizer = activity.organizerUserId === input.actorUserId;
  if (!isOrganizer) {
    throw new ApiError(403, "activity_not_owner", "只有发起人可以发布活动通知。");
  }
  const body = input.body.trim();
  if (!body) throw new ApiError(400, "empty_update", "通知内容不能为空。");
  if (body.length > 1000) throw new ApiError(400, "update_too_long", "通知内容不能超过 1000 字。");

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(activityUpdates)
      .values({
        activityId: activity.id,
        authorUserId: input.actorUserId,
        kind: input.kind ?? "change",
        body,
      })
      .returning();
    const recipients = await tx
      .select({ userId: activitySignups.userId })
      .from(activitySignups)
      .where(
        and(
          eq(activitySignups.activityId, activity.id),
          inArray(activitySignups.status, ["confirmed", "waitlisted", "checked_in"]),
        ),
      );
    await Promise.all(
      recipients.map((row) =>
        notifyActivity(tx, {
          recipientId: row.userId,
          actorId: input.actorUserId,
          eventKey: `activity-update:${created.id}:${row.userId}`,
          entityId: activity.id,
          title: "活动有新通知",
          body: `「${activity.title}」：${body.slice(0, 60)}`,
        }),
      ),
    );
    await recordActivityEvent(tx, {
      activityId: activity.id,
      actorUserId: input.actorUserId,
      type: "updated",
      payload: { kind: created.kind, notified: recipients.length },
    });
    return created;
  });
}

export async function listActivitySignups(
  db: Database,
  input: { activityId: string; actorUserId: string; isStaff?: boolean },
): Promise<Array<ActivitySignupRow & { nickname: string | null; handle: string; note: string | null }>> {
  const [activity] = await db
    .select()
    .from(activities)
    .where(eq(activities.id, input.activityId))
    .limit(1);
  if (!activity) throw new ApiError(404, "activity_not_found", "活动不存在。");
  if (activity.organizerUserId !== input.actorUserId && !input.isStaff) {
    throw new ApiError(403, "activity_not_owner", "只有发起人可以查看报名名单。");
  }
  return db
    .select({
      id: activitySignups.id,
      activityId: activitySignups.activityId,
      userId: activitySignups.userId,
      status: activitySignups.status,
      note: activitySignups.note,
      waitlistPosition: activitySignups.waitlistPosition,
      idempotencyKey: activitySignups.idempotencyKey,
      confirmedAt: activitySignups.confirmedAt,
      cancelledAt: activitySignups.cancelledAt,
      checkedInAt: activitySignups.checkedInAt,
      checkedInByUserId: activitySignups.checkedInByUserId,
      version: activitySignups.version,
      createdAt: activitySignups.createdAt,
      updatedAt: activitySignups.updatedAt,
      nickname: profiles.nickname,
      handle: users.handle,
    })
    .from(activitySignups)
    .innerJoin(users, eq(users.id, activitySignups.userId))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(
      and(
        eq(activitySignups.activityId, activity.id),
        inArray(activitySignups.status, ["confirmed", "waitlisted", "checked_in", "no_show"]),
      ),
    )
    .orderBy(asc(activitySignups.waitlistPosition), asc(activitySignups.createdAt));
}

export async function listPendingActivities(
  db: Database,
  input: { limit?: number } = {},
): Promise<Array<ActivityRow & { organizerNickname: string | null; organizerHandle: string }>> {
  const limit = Math.min(Math.max(input.limit ?? 30, 1), 100);
  return db
    .select({
      id: activities.id,
      organizerUserId: activities.organizerUserId,
      circleId: activities.circleId,
      title: activities.title,
      summary: activities.summary,
      body: activities.body,
      coverMediaId: activities.coverMediaId,
      category: activities.category,
      mode: activities.mode,
      locationName: activities.locationName,
      locationDetail: activities.locationDetail,
      campusPlaceId: activities.campusPlaceId,
      startAt: activities.startAt,
      endAt: activities.endAt,
      signupOpenAt: activities.signupOpenAt,
      signupCloseAt: activities.signupCloseAt,
      capacity: activities.capacity,
      waitlistEnabled: activities.waitlistEnabled,
      requireVerified: activities.requireVerified,
      visibility: activities.visibility,
      status: activities.status,
      auditStatus: activities.auditStatus,
      riskLevel: activities.riskLevel,
      riskScore: activities.riskScore,
      riskReasonCodes: activities.riskReasonCodes,
      riskRuleVersion: activities.riskRuleVersion,
      riskEvaluatedAt: activities.riskEvaluatedAt,
      cancelReason: activities.cancelReason,
      reviewedByStaffId: activities.reviewedByStaffId,
      reviewedAt: activities.reviewedAt,
      version: activities.version,
      deletedAt: activities.deletedAt,
      createdAt: activities.createdAt,
      updatedAt: activities.updatedAt,
      organizerNickname: profiles.nickname,
      organizerHandle: users.handle,
    })
    .from(activities)
    .innerJoin(users, eq(users.id, activities.organizerUserId))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(
      and(
        eq(activities.status, "pending_review"),
        isNull(activities.deletedAt),
      ),
    )
    .orderBy(asc(activities.createdAt))
    .limit(limit);
}

export async function findActivityCover(
  db: Database,
  mediaId: string,
): Promise<{ id: string; url: string | null } | null> {
  const [row] = await db
    .select({ id: mediaAssets.id, publicUrl: mediaAssets.publicUrl })
    .from(mediaAssets)
    .where(eq(mediaAssets.id, mediaId))
    .limit(1);
  return row ? { id: row.id, url: row.publicUrl } : null;
}

export async function countActivitySignupsForUser(
  db: Database,
  userId: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(activitySignups)
    .where(
      and(
        eq(activitySignups.userId, userId),
        inArray(activitySignups.status, ["confirmed", "waitlisted", "checked_in"]),
      ),
    );
  return Number(row?.total ?? 0);
}

export function activityLink(activityId: string): string {
  return `/activities/${activityId}`;
}

export async function notifyActivityPush(
  recipientId: string,
  title: string,
  body: string,
): Promise<void> {
  notifyUserPush(recipientId, { title, body, category: "activity" });
}

export async function lookupActivitySignup(
  db: Database,
  input: { activityId: string; userId: string },
): Promise<ActivitySignupRow | null> {
  const [row] = await db
    .select()
    .from(activitySignups)
    .where(
      and(
        eq(activitySignups.activityId, input.activityId),
        eq(activitySignups.userId, input.userId),
      ),
    )
    .orderBy(desc(activitySignups.createdAt))
    .limit(1);
  return row ?? null;
}

export async function expireStaleActivities(
  db: Database,
  input: { now?: Date } = {},
): Promise<number> {
  const now = input.now ?? new Date();
  const stale = await db
    .select({ id: activities.id })
    .from(activities)
    .where(
      and(
        eq(activities.status, "published"),
        lt(activities.endAt, new Date(now.getTime() - 30 * DAY)),
        isNull(activities.deletedAt),
      ),
    )
    .limit(200);
  if (stale.length === 0) return 0;
  await db
    .update(activities)
    .set({ status: "archived", updatedAt: now })
    .where(inArray(activities.id, stale.map((row) => row.id)));
  return stale.length;
}

export const activityInternals = {
  recordActivityEvent,
  notifyActivity,
  promoteNextWaitlisted,
  HOUR,
  DAY,
};