import type { CampusAccessStatus } from "@/lib/campus-capabilities";

export type IdentityType =
  | "student"
  | "alumni"
  | "staff"
  | "organization"
  | "institution"
  | "campus_service";
export type IdentityClaimStatus = "active" | "expired" | "revoked";

export type IdentityMarkViewModel = {
  type: IdentityType;
  label: string;
  shortLabel: string;
  status: "verified" | "pending" | "unverified";
  subjectId: string;
  subjectType: "user" | "organization";
};

/**
 * Public identity UI must be derived from an active identity claim, never from
 * the legacy account summary status. The latter also carries private workflow
 * states such as pending/rejected and can lag behind claim revocation.
 */
export function publicIdentityAccessStatus(
  identity: Pick<IdentityMarkViewModel, "status"> | null | undefined,
): CampusAccessStatus {
  return identity?.status === "verified" ? "approved" : "unverified";
}

export type GrowthStage = "初识" | "熟手" | "进阶" | "资深" | "典范";

export type GrowthStageProgress = {
  /** 从 1 开始的阶段等级：「初识」= Lv.1，避免界面上出现 Lv.0。 */
  level: 1 | 2 | 3 | 4 | 5;
  currentThreshold: number;
  nextThreshold: number | null;
  percent: number;
};

export type GrowthSummaryViewModel = {
  score: number;
  stage: GrowthStage;
  nextStage: GrowthStage | null;
  nextThreshold: number | null;
  remaining: number;
  updatedAt: string | null;
};

export type GrowthEventViewModel = {
  id: string;
  eventKey: string;
  type: string;
  points: number;
  description: string;
  sourceType: string | null;
  sourceId: string | null;
  occurredAt: string;
  revokedAt: string | null;
  revokedReason: string;
};

export type BadgeLifecycleState =
  | "locked"
  | "progress"
  | "active"
  | "expiring"
  | "expired"
  | "revoked";

export type EntitlementViewModel = {
  id: string;
  key: string;
  quantity: number;
  status: "active" | "expired" | "revoked";
  source: string;
  reason: string;
  startsAt: string;
  expiresAt: string | null;
};

export type OrganizationViewModel = {
  id: string;
  accountId: string | null;
  slug: string;
  name: string;
  initials: string;
  bio: string;
  status: "pending" | "active" | "suspended" | "revoked";
  verified: boolean;
  avatarUrl: string | null;
  coverUrl: string | null;
  memberCount: number;
  viewerRole: "owner" | "admin" | "editor" | null;
};

export const GROWTH_STAGE_THRESHOLDS: Array<{
  stage: GrowthStage;
  threshold: number;
}> = [
  { stage: "初识", threshold: 0 },
  { stage: "熟手", threshold: 50 },
  { stage: "进阶", threshold: 150 },
  { stage: "资深", threshold: 350 },
  { stage: "典范", threshold: 700 },
];

export function growthSummary(
  score: number,
  updatedAt?: string | Date | null,
): GrowthSummaryViewModel {
  const normalized = Math.max(0, Math.floor(score));
  const current = [...GROWTH_STAGE_THRESHOLDS]
    .reverse()
    .find((entry) => normalized >= entry.threshold) ??
    GROWTH_STAGE_THRESHOLDS[0];
  const currentIndex = GROWTH_STAGE_THRESHOLDS.findIndex(
    (entry) => entry.stage === current.stage,
  );
  const next = GROWTH_STAGE_THRESHOLDS[currentIndex + 1] ?? null;
  return {
    score: normalized,
    stage: current.stage,
    nextStage: next?.stage ?? null,
    nextThreshold: next?.threshold ?? null,
    remaining: next ? Math.max(0, next.threshold - normalized) : 0,
    updatedAt:
      updatedAt instanceof Date
        ? updatedAt.toISOString()
        : updatedAt ?? null,
  };
}

export function growthStageProgress(
  summary: GrowthSummaryViewModel,
): GrowthStageProgress {
  const index = Math.max(
    0,
    GROWTH_STAGE_THRESHOLDS.findIndex(
      (entry) => entry.stage === summary.stage,
    ),
  ) as 0 | 1 | 2 | 3 | 4;
  const currentThreshold = GROWTH_STAGE_THRESHOLDS[index]?.threshold ?? 0;
  const nextThreshold =
    summary.nextThreshold ??
    GROWTH_STAGE_THRESHOLDS[index + 1]?.threshold ??
    null;
  const percent = nextThreshold
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((summary.score - currentThreshold) /
              Math.max(1, nextThreshold - currentThreshold)) *
              100,
          ),
        ),
      )
    : 100;

  return {
    level: (index + 1) as 1 | 2 | 3 | 4 | 5,
    currentThreshold,
    nextThreshold,
    percent,
  };
}

const identityPriority: IdentityType[] = [
  "staff",
  "student",
  "alumni",
  "institution",
  "organization",
  "campus_service",
];

export function isEntityIdentityType(type: IdentityType) {
  return ["organization", "institution", "campus_service"].includes(type);
}

export function identityLabel(type: IdentityType) {
  if (type === "staff") return "教职工身份已认证";
  if (type === "alumni") return "校友身份已认证";
  if (type === "organization") return "校园组织已认证";
  if (type === "institution") return "校园机构已认证";
  if (type === "campus_service") return "校园服务商家已认证";
  return "广外在校生 · 已核验";
}

export function identityShortLabel(type: IdentityType) {
  if (type === "staff") return "教职工认证";
  if (type === "alumni") return "校友认证";
  if (type === "organization") return "组织认证";
  if (type === "institution") return "机构认证";
  if (type === "campus_service") return "校园服务认证";
  return "广外在校生";
}

export function primaryIdentityMark(
  claims: Array<{
    type: IdentityType;
    status: IdentityClaimStatus;
    userId?: string | null;
    organizationId?: string | null;
  }>,
): IdentityMarkViewModel | null {
  const active = claims.filter((claim) => claim.status === "active");
  const claim = identityPriority
    .map((type) => active.find((item) => item.type === type))
    .find(Boolean);
  if (!claim) return null;
  return {
    type: claim.type,
    label: identityLabel(claim.type),
    shortLabel: identityShortLabel(claim.type),
    status: "verified",
    subjectId: claim.userId ?? claim.organizationId ?? "",
    subjectType: claim.organizationId ? "organization" : "user",
  };
}

export function legacyIdentityMark(
  userId: string,
  status?: CampusAccessStatus | null,
): IdentityMarkViewModel | null {
  if (status !== "approved") return null;
  return {
    type: "student",
    label: identityLabel("student"),
    shortLabel: identityShortLabel("student"),
    status: "verified",
    subjectId: userId,
    subjectType: "user",
  };
}

export type IdentityVerificationRecord = {
  type?: IdentityType | null;
  status: string;
  organizationId?: string | null;
};

/**
 * Resolve the public mark from authoritative verification records. Mock and
 * API adapters use the same precedence so an alumnus or staff account cannot
 * silently fall back to the legacy student glyph on another surface.
 */
export function identityMarkFromVerificationRecords(
  subjectId: string,
  records: IdentityVerificationRecord[] | null | undefined,
  _legacyStatus?: CampusAccessStatus | null,
) {
  return primaryIdentityMark(
    (records ?? [])
      .filter(
        (record) =>
          record.status === "approved" && !record.organizationId,
      )
      .map((record) => ({
        type: record.type ?? "student",
        status: "active" as const,
        userId: subjectId,
      })),
  );
}
