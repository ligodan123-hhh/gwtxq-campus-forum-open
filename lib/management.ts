import type { ModerationReviewContextViewModel } from "@/lib/moderation-review-context";

export const MANAGEMENT_CAPABILITIES = [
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
  // C6 Sprint A: fine-grained operations capabilities (avoid platform.admin blanket).
  "notice.manage",
  "email.delivery.read",
  "feedback.read",
  "feedback.manage",
  "content.pin",
  "content.recommend",
  "badge.definition.manage",
  "account.designation.manage",
  "account.distribution.manage",
] as const;

export type ManagementCapability = (typeof MANAGEMENT_CAPABILITIES)[number];
export type ManagementScopeType = "global" | "circle" | "organization";
export type PlatformStaffRole = "owner" | "reviewer";

export type PlatformPolicyVersionViewModel = {
  id: string;
  policyKey: "terms" | "privacy" | "community_guidelines";
  version: number;
  status: "draft" | "published" | "replaced";
  title: string;
  summary: string;
  content: string;
  requiresAcknowledgement: boolean;
  createdBy: {
    id: string;
    nickname: string;
    handle: string;
  };
  publishedBy: {
    id: string;
    nickname: string;
    handle: string;
  } | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const ADMIN_POST_TYPE_LABELS: Record<string, string> = {
  daily: "校园日常",
  circle: "圈子动态",
  market: "二手闲置",
  errand: "校园跑腿",
  skills: "技能服务",
  buddy: "寻找搭子",
  lost: "失物招领",
  treehole: "树洞内容",
};

const ADMIN_VISIBILITY_LABELS: Record<string, string> = {
  public: "全站可见",
  followers: "仅关注者可见",
  private: "仅自己可见",
};

const ADMIN_CIRCLE_VISIBILITY_LABELS: Record<string, string> = {
  public: "公开圈子",
  followers: "受限可见圈子",
  private: "私密圈子",
};

const CAMPUS_ACCESS_STATUS_LABELS: Record<string, string> = {
  unverified: "身份待认证",
  pending: "认证审核中",
  needs_changes: "待补充材料",
  approved: "身份已认证",
  rejected: "认证未通过",
  revoked: "认证已撤销",
};

const IDENTITY_CLAIM_TYPE_LABELS: Record<string, string> = {
  student: "学生身份",
  alumni: "校友身份",
  staff: "教职工身份",
  organization: "校园组织",
};

const IDENTITY_CLAIM_STATUS_LABELS: Record<string, string> = {
  active: "有效",
  expired: "已过期",
  revoked: "已撤销",
};

const PLATFORM_STAFF_ROLE_LABELS: Record<PlatformStaffRole, string> = {
  owner: "创始人",
  reviewer: "审核员",
};

function presentationLabel(
  labels: Record<string, string>,
  value: string,
  fallback: string,
) {
  return labels[value] ?? fallback;
}

export function adminPostTypeLabel(value: string) {
  return presentationLabel(ADMIN_POST_TYPE_LABELS, value, "其他内容");
}

export function adminVisibilityLabel(value: string) {
  return presentationLabel(ADMIN_VISIBILITY_LABELS, value, "可见范围待确认");
}

export function adminCircleVisibilityLabel(value: string) {
  return presentationLabel(
    ADMIN_CIRCLE_VISIBILITY_LABELS,
    value,
    "圈子可见范围待确认",
  );
}

export function campusAccessStatusLabel(value: string) {
  return presentationLabel(
    CAMPUS_ACCESS_STATUS_LABELS,
    value,
    "身份状态待确认",
  );
}

export function identityClaimTypeLabel(value: string) {
  return presentationLabel(
    IDENTITY_CLAIM_TYPE_LABELS,
    value,
    "其他身份",
  );
}

export function identityClaimStatusLabel(value: string) {
  return presentationLabel(
    IDENTITY_CLAIM_STATUS_LABELS,
    value,
    "状态待确认",
  );
}

export function platformStaffRoleLabel(role: PlatformStaffRole) {
  return PLATFORM_STAFF_ROLE_LABELS[role];
}

export type ManagementScope = {
  key: string;
  type: ManagementScopeType;
  id: string | null;
  name: string;
  roleKey: string;
  roleLabel: string;
  capabilities: ManagementCapability[];
  href: string;
  expiresAt: string | null;
};

export type ManagementContextViewModel = {
  hasManagementAccess: boolean;
  primaryRoleLabel: string | null;
  scopes: ManagementScope[];
  effectiveCapabilities: ManagementCapability[];
};

export type ManagementWorkspaceResource = {
  key: string;
  scopeType: ManagementScopeType;
  scopeId: string | null;
  name: string;
  roleLabel: string;
  href: string;
  description: string;
  pendingCount: number;
  avatarUrl?: string | null;
};

export type ManagementWorkspaceViewModel = {
  primaryRoleLabel: string | null;
  totalPendingCount: number;
  resources: ManagementWorkspaceResource[];
  platformHref: string | null;
};

export type AdminOperationTargetType =
  | "post"
  | "comment"
  | "user"
  | "circle"
  | "organization"
  | "system";

export type AdminOperationItemViewModel = {
  id: string;
  targetType: AdminOperationTargetType;
  title: string;
  subtitle: string;
  status: string;
  meta: string;
  updatedAt: string | null;
  openCaseId: string | null;
  activeActionTypes: string[];
  avatarUrl?: string | null;
  risk?: {
    level: "LOW" | "MEDIUM" | "HIGH";
    score: number;
    reasonCodes: string[];
    ruleVersion: number;
    visibility: "public" | "limited" | "held" | "removed";
  };
};

export type AdminOperationDetailViewModel = {
  item: AdminOperationItemViewModel;
  snapshot: Record<string, unknown>;
  activeActions: Array<{
    id: string;
    actionType: string;
    userMessage: string;
    expiresAt: string | null;
    createdAt: string;
  }>;
  actionHistory: Array<{
    id: string;
    actionType: string;
    status: string;
    userMessage: string;
    createdAt: string;
  }>;
  relatedCaseId: string | null;
  reviewContext?: ModerationReviewContextViewModel;
  identityClaims?: Array<{
    id: string;
    requestId: string;
    type: string;
    status: string;
    primary: boolean;
    expiresAt: string | null;
  }>;
  adminControls?: {
    canAdministerIdentity: boolean;
    canManageStaffRoles: boolean;
    canApplyMajorRestrictions: boolean;
  };
  userSummary?: {
    email: string;
    handle: string;
    createdAt: string;
    lifecycleStatus: string;
    emailVerified: boolean;
    campusAccessStatus: string;
    profile: {
      nickname: string;
      college: string;
      major: string | null;
      year: string;
      bio: string;
    };
    counts: {
      posts: number;
      comments: number;
      circlesOwned: number;
      circleMemberships: number;
      followers: number;
      following: number;
      activeSessions: number;
      activeBadges: number;
    };
  };
};

export type ManagementResource = {
  scopeType: ManagementScopeType;
  scopeId?: string | null;
};

export const ADMIN_SECTION_CAPABILITIES = {
  overview: ["platform.analytics.read", "report.read"],
  cases: ["report.read"],
  content: ["content.review"],
  activities: ["content.review"],
  appeals: ["appeal.review"],
  users: ["user.read"],
  feedback: ["feedback.read"],
  verifications: ["verification.review"],
  circles: ["circle.archive", "circle.restore"],
  roles: ["platform.admin"],
  badges: ["badge.read"],
  growth: ["growth.adjust", "badge.read"],
  community_ops: ["content.recommend"],
  commerce: ["product.manage", "order.read"],
  ads: ["ad.review", "ad.manage"],
  notifications: ["notice.manage"],
  policies: ["platform.admin"],
  flags: ["feature.configure"],
  audit: ["audit.read"],
  email_deliveries: ["email.delivery.read"],
  system: ["system.read"],
} as const satisfies Record<string, readonly ManagementCapability[]>;

export type AdminSection = keyof typeof ADMIN_SECTION_CAPABILITIES;

export const ADMIN_SECTION_ORDER: AdminSection[] = [
  "overview",
  "cases",
  "content",
  "activities",
  "appeals",
  "users",
  "feedback",
  "verifications",
  "circles",
  "roles",
  "badges",
  "growth",
  "community_ops",
  "commerce",
  "ads",
  "notifications",
  "policies",
  "flags",
  "audit",
  "email_deliveries",
  "system",
];

export function hasAnyCapability(
  capabilities: readonly ManagementCapability[],
  required: readonly ManagementCapability[],
) {
  return required.some((capability) => capabilities.includes(capability));
}

export function allowedAdminSections(
  capabilities: readonly ManagementCapability[],
) {
  return ADMIN_SECTION_ORDER.filter((section) =>
    hasAnyCapability(capabilities, ADMIN_SECTION_CAPABILITIES[section]),
  );
}
