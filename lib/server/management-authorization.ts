import { cache } from "react";
import {
  and,
  eq,
  gt,
  inArray,
  isNull,
  or,
} from "drizzle-orm";

import {
  platformStaffRoleLabel,
  type ManagementCapability,
  type ManagementContextViewModel,
  type ManagementResource,
  type ManagementScope,
  type ManagementWorkspaceViewModel,
  type PlatformStaffRole,
} from "@/lib/management";
import { ApiError } from "@/lib/server/api-response";
import { requireStaffSessionViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  circleAvatarFromMap,
  loadCircleAvatarMap,
} from "@/lib/server/circle-avatar";
import {
  circleMembers,
  circles,
  moderationAppeals,
  moderationCases,
  platformAuditLogs,
  posts,
  verificationRequests,
} from "@/lib/server/db/schema";

const ALL_CAPABILITIES: ManagementCapability[] = [
  "platform.admin",
  "platform.analytics.read",
  "user.read",
  "user.warn",
  "user.suspend",
  "user.ban",
  "verification.review",
  "content.review",
  "content.hide",
  "content.delete",
  "report.read",
  "report.assign",
  "report.resolve",
  "appeal.review",
  "circle.create",
  "circle.manage",
  "circle.archive",
  "circle.restore",
  "circle.member.manage",
  "circle.role.assign",
  "circle.content.moderate",
  "organization.manage",
  "badge.read",
  "badge.grant",
  "badge.revoke",
  "growth.adjust",
  "product.manage",
  "order.read",
  "order.refund",
  "entitlement.read",
  "entitlement.grant",
  "entitlement.revoke",
  "ad.review",
  "ad.manage",
  "announcement.manage",
  "feature.configure",
  "audit.read",
  "system.read",
  "conversation.evidence.read",
  "notice.manage",
  "email.delivery.read",
  "feedback.read",
  "feedback.manage",
  "content.pin",
  "content.recommend",
  "badge.definition.manage",
  "account.designation.manage",
  "account.distribution.manage",
];

export const STAFF_CAPABILITIES: Record<
  PlatformStaffRole,
  ManagementCapability[]
> = {
  owner: ALL_CAPABILITIES,
  reviewer: [
    "platform.analytics.read",
    "content.review",
    "content.hide",
    "content.delete",
    "user.read",
    "user.warn",
    "user.suspend",
    "verification.review",
    "ad.review",
    "report.read",
    "report.assign",
    "report.resolve",
    "appeal.review",
    "circle.archive",
    "circle.restore",
    "audit.read",
    "conversation.evidence.read",
    "email.delivery.read",
    "feedback.read",
  ],
};

export function staffCapabilities(role: PlatformStaffRole) {
  return STAFF_CAPABILITIES[role];
}

export function staffPlatformScope(role: PlatformStaffRole): ManagementScope {
  return {
    key: "global:platform",
    type: "global",
    id: null,
    name: "平台管理",
    roleKey: role,
    roleLabel: platformStaffRoleLabel(role),
    capabilities: staffCapabilities(role),
    href: "/admin",
    expiresAt: null,
  };
}

const CIRCLE_OWNER_CAPABILITIES: ManagementCapability[] = [
  "circle.manage",
  "circle.member.manage",
  "circle.role.assign",
  "circle.content.moderate",
  "report.read",
  "report.resolve",
];

const CIRCLE_ADMIN_CAPABILITIES: ManagementCapability[] = [
  "circle.manage",
  "circle.member.manage",
  "circle.content.moderate",
  "report.read",
  "report.resolve",
];

function uniqueCapabilities(
  values: Iterable<ManagementCapability>,
): ManagementCapability[] {
  return Array.from(new Set(values));
}

export const getManagementContext = cache(async function getManagementContext(
  userId: string,
  options: { includePlatform?: boolean } = {},
): Promise<ManagementContextViewModel> {
  const db = getDatabase();
  const now = new Date();
  const circleRows = await db
      .select({ membership: circleMembers, circle: circles })
      .from(circleMembers)
      .innerJoin(circles, eq(circles.id, circleMembers.circleId))
      .where(
        and(
          eq(circleMembers.userId, userId),
          inArray(circleMembers.role, ["owner", "admin"]),
          eq(circles.lifecycleStatus, "active"),
        ),
      );

  const scopes: ManagementScope[] = [];

  for (const { membership, circle } of circleRows) {
    const owner = membership.role === "owner";
    scopes.push({
      key: `circle:${circle.id}`,
      type: "circle",
      id: circle.id,
      name: circle.name,
      roleKey: owner ? "circle_owner" : "circle_admin",
      roleLabel: owner ? "圈主" : "圈子管理员",
      capabilities: owner
        ? CIRCLE_OWNER_CAPABILITIES
        : CIRCLE_ADMIN_CAPABILITIES,
      href: `/circles/${circle.slug}?manage=1&from=${encodeURIComponent("/manage")}`,
      expiresAt: null,
    });
  }

  return {
    hasManagementAccess: scopes.length > 0,
    primaryRoleLabel: scopes[0]?.roleLabel ?? null,
    scopes,
    effectiveCapabilities: uniqueCapabilities(
      scopes.flatMap((scope) => scope.capabilities),
    ),
  };
});

export async function getManagementWorkspace(
  userId: string,
  options: { includePlatform?: boolean } = {},
): Promise<ManagementWorkspaceViewModel> {
  const context = await getManagementContext(userId, options);
  const db = getDatabase();
  const circleScopeIds = context.scopes
    .filter((scope) => scope.type === "circle" && scope.id)
    .map((scope) => scope.id as string);
  const circleRows = circleScopeIds.length
    ? await db
        .select({ id: circles.id, avatarMediaId: circles.avatarMediaId })
        .from(circles)
        .where(inArray(circles.id, circleScopeIds))
    : [];
  const circleAvatarMap = await loadCircleAvatarMap(
    circleRows.map((circle) => circle.avatarMediaId),
  );
  const circleAvatarUrlById = new Map(
    circleRows.map((circle) => [
      circle.id,
      circleAvatarFromMap(circle.avatarMediaId, circleAvatarMap)?.publicUrl ?? null,
    ]),
  );
  const resources = await Promise.all(
    context.scopes.map(async (scope) => {
      let pendingCount = 0;
      let description = "";
      if (scope.type === "global") {
        const [cases, appeals, verifications] = await Promise.all([
          db.$count(
            moderationCases,
            inArray(moderationCases.status, ["open", "in_review"]),
          ),
          db.$count(
            moderationAppeals,
            inArray(moderationAppeals.status, ["submitted", "in_review"]),
          ),
          db.$count(
            verificationRequests,
            eq(verificationRequests.status, "pending"),
          ),
        ]);
        pendingCount = cases + appeals + verifications;
        description =
          "处理平台举报、身份审核、申诉与受权限约束的运营事项。";
      } else if (scope.type === "circle" && scope.id) {
        const [pendingPosts, cases] = await Promise.all([
          db.$count(
            posts,
            and(
              eq(posts.circleId, scope.id),
              eq(posts.auditStatus, "pending"),
              isNull(posts.deletedAt),
            ),
          ),
          db.$count(
            moderationCases,
            and(
              eq(moderationCases.targetType, "circle"),
              eq(moderationCases.targetId, scope.id),
              inArray(moderationCases.status, ["open", "in_review"]),
            ),
          ),
        ]);
        pendingCount = pendingPosts + cases;
        description =
          scope.roleKey === "circle_owner"
            ? "维护圈子资料、成员角色、公告与圈内内容。"
            : "协助维护圈子成员、公告与圈内内容。";
      } else if (scope.type === "organization" && scope.id) {
        const [pendingPosts, cases] = await Promise.all([
          db.$count(
            posts,
            and(
              eq(posts.organizationId, scope.id),
              eq(posts.auditStatus, "pending"),
              isNull(posts.deletedAt),
            ),
          ),
          db.$count(
            moderationCases,
            and(
              eq(moderationCases.targetType, "organization"),
              eq(moderationCases.targetId, scope.id),
              inArray(moderationCases.status, ["open", "in_review"]),
            ),
          ),
        ]);
        pendingCount = pendingPosts + cases;
        description =
          "维护组织主页、成员职责、活动公告和组织内容。";
      }
      return {
        key: scope.key,
        scopeType: scope.type,
        scopeId: scope.id,
        name: scope.name,
        roleLabel: scope.roleLabel,
        href: scope.href,
        description,
        pendingCount,
        avatarUrl:
          scope.type === "circle" && scope.id
            ? circleAvatarUrlById.get(scope.id) ?? null
            : null,
      };
    }),
  );
  return {
    primaryRoleLabel: context.primaryRoleLabel,
    totalPendingCount: resources.reduce(
      (total, resource) => total + resource.pendingCount,
      0,
    ),
    resources,
    platformHref:
      context.scopes.find((scope) => scope.type === "global")?.href ?? null,
  };
}

export async function canManage(
  userId: string,
  capability: ManagementCapability,
  resource: ManagementResource = { scopeType: "global" },
) {
  const context = await getManagementContext(userId);
  return context.scopes.some((scope) => {
    if (!scope.capabilities.includes(capability)) return false;
    if (scope.type === "global") return resource.scopeType === "global";
    if (scope.type !== resource.scopeType) return false;
    return Boolean(scope.id && resource.scopeId && scope.id === resource.scopeId);
  });
}

export async function requireManagementCapability(
  userId: string,
  capability: ManagementCapability,
  resource: ManagementResource = { scopeType: "global" },
) {
  if (!(await canManage(userId, capability, resource))) {
    throw new ApiError(
      403,
      "management_capability_required",
      "当前管理身份或作用范围没有执行该操作的权限。",
    );
  }
}

export async function requirePlatformCapability(
  capability: ManagementCapability,
) {
  const viewer = await requireStaffSessionViewer();
  if (viewer.staffAccount.requiresPasswordReset) {
    throw new ApiError(
      403,
      "staff_password_reset_required",
      "首次登录必须先修改后台临时密码。",
    );
  }
  if (!viewer.mfaVerifiedAt) {
    throw new ApiError(403, "staff_mfa_required", "请重新登录并完成后台双重验证。");
  }
  if (!staffCapabilities(viewer.staffAccount.role).includes(capability))
    throw new ApiError(
      403,
      "management_capability_required",
      "当前后台角色没有执行该操作的权限。",
    );
  return viewer;
}

export async function recordPlatformAudit(input: {
  actorId: string;
  capability: ManagementCapability;
  action: string;
  scopeType?: "global" | "circle" | "organization";
  scopeId?: string | null;
  targetType: string;
  targetId: string;
  idempotencyKey?: string;
  reason?: string;
  metadata?: Record<string, string | number | boolean | null>;
}) {
  await getDatabase().insert(platformAuditLogs).values({
    actorStaffId: input.actorId,
    capability: input.capability,
    action: input.action,
    scopeType: input.scopeType ?? "global",
    scopeId: input.scopeId ?? null,
    targetType: input.targetType,
    targetId: input.targetId,
    idempotencyKey: input.idempotencyKey,
    reason: input.reason ?? "",
    metadata: input.metadata ?? {},
  });
}
