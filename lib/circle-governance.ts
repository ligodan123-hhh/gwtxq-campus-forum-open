import { circles, getAllUsers, homeFeed, type AuditStatus } from "@/lib/mock-data";
import type { MockStoreState } from "@/lib/mock-store";
import {
  buildCircleCreationBadgeProgress,
  countQualifiedComments,
  CIRCLE_CREATION_BADGE_REQUIREMENTS,
  type CircleCreationBadgeProgress,
} from "@/lib/badge-rules";

export type CircleValidationResult = {
  allowed: boolean;
  code: "allowed" | "reserved_domain" | "duplicate" | "similar";
  message: string;
  matchedCircle?: { name: string; slug: string };
  suggestedHref?: string;
};

type CircleCandidate = {
  name: string;
  category?: string;
  description?: string;
  tags?: string[];
};

type ExistingCircle = {
  name: string;
  slug: string;
  category?: string;
};

const RESERVED_DOMAINS = [
  { name: "二手市场", slug: "market", href: "/post/new?type=market", category: "二手", keywords: ["二手", "闲置", "教材交易", "旧书交易", "物品转让", "买卖"] },
  { name: "校园跑腿", slug: "errand", href: "/post/new?type=errand", category: "跑腿", keywords: ["跑腿", "取快递", "代取", "代送", "带饭", "打印互助"] },
  { name: "同校技能服务", slug: "skills", href: "/post/new?type=skills", category: "技能", keywords: ["技能服务", "技能交换", "接单", "陪玩", "家教服务", "有偿答疑"] },
  { name: "寻找搭子", slug: "buddy", href: "/post/new?type=buddy", category: "搭子", keywords: ["搭子", "约伴", "饭搭", "自习搭", "运动搭", "活动组队"] },
  { name: "失物招领互助", slug: "lost-found", href: "/post/new?type=lost", category: "失物", keywords: ["失物", "招领", "寻物", "认领"] },
  { name: "树洞与吐槽", slug: "treehole", href: "/post/new?type=treehole", category: "树洞", keywords: ["树洞", "匿名倾诉", "匿名吐槽"] },
] as const;

function normalized(value: string) {
  return value
    .toLowerCase()
    .replace(/广外|同学|校园|社区|交流|互助|小组|社群|圈子|圈/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function bigrams(value: string) {
  const text = normalized(value);
  if (text.length < 2) return new Set(text ? [text] : []);
  return new Set(Array.from({ length: text.length - 1 }, (_, index) => text.slice(index, index + 2)));
}

function similarity(left: string, right: string) {
  const a = bigrams(left);
  const b = bigrams(right);
  if (!a.size || !b.size) return 0;
  const intersection = [...a].filter((item) => b.has(item)).length;
  return intersection / new Set([...a, ...b]).size;
}

export function validateCircleCandidate(candidate: CircleCandidate, existing: ExistingCircle[]): CircleValidationResult {
  const combined = [candidate.name, candidate.category, candidate.description, ...(candidate.tags ?? [])]
    .filter(Boolean)
    .join(" ");
  const compact = normalized(combined);
  const reserved = RESERVED_DOMAINS.find(
    (domain) => candidate.category === domain.category || domain.keywords.some((keyword) => compact.includes(normalized(keyword))),
  );
  if (reserved) return {
    allowed: false,
    code: "reserved_domain",
    message: `“${reserved.name}”已经承载这类需求，请直接发布一条对应信息。`,
    matchedCircle: { name: reserved.name, slug: reserved.slug },
    suggestedHref: reserved.href,
  };

  const exact = existing.find((circle) => normalized(circle.name) === normalized(candidate.name));
  if (exact) return {
    allowed: false,
    code: "duplicate",
    message: `已经有“${exact.name}”，可以直接加入并参与讨论。`,
    matchedCircle: { name: exact.name, slug: exact.slug },
    suggestedHref: `/circles/${exact.slug}`,
  };

  const similar = existing
    .map((circle) => ({ circle, score: similarity(circle.name, candidate.name) }))
    .sort((a, b) => b.score - a.score)[0];
  if (similar && similar.score >= 0.66) return {
    allowed: false,
    code: "similar",
    message: `主题与“${similar.circle.name}”非常接近，建议先查看已有圈子。`,
    matchedCircle: { name: similar.circle.name, slug: similar.circle.slug },
    suggestedHref: `/circles/${similar.circle.slug}`,
  };

  return { allowed: true, code: "allowed", message: "这是一个适合长期讨论的圈子主题，可以继续创建。" };
}

export const DUPLICATE_SEED_CIRCLE_SLUGS = ["food-map", "secondhand-market", "lost-found-help"] as const;

export type CircleContributionType = "check_in" | "approved_post" | "valid_comment";

export type CircleContributionEvent = {
  id: string;
  eventKey: string;
  circleSlug: string;
  userId: string;
  type: CircleContributionType;
  points: number;
  entityId?: string;
  occurredAt: string;
  revokedAt?: string;
};

export type CircleOwnershipInvitationStatus = "pending" | "accepted" | "declined" | "cancelled";

export type CircleOwnershipInvitation = {
  id: string;
  transferId: string;
  circleSlug: string;
  fromOwnerId: string;
  candidateUserId: string;
  status: CircleOwnershipInvitationStatus;
  createdAt: string;
  respondedAt?: string;
};

/** Legacy records remain readable for audit, but no longer increase circle quota. */
export type CapabilityEntitlement = {
  id: string;
  userId: string;
  key: string;
  quantity: number;
  source: "admin" | "campaign" | "future_purchase";
  status: "active" | "revoked" | "expired";
  createdAt: string;
  expiresAt?: string;
};

export type CircleCreationEligibility = {
  canCreate: boolean;
  accountReady: boolean;
  studentIdentityVerified: boolean;
  /** @deprecated Use studentIdentityVerified. Kept for serialized clients. */
  campusIdentityVerified: boolean;
  contributorQualified: boolean;
  badgeRequirements: CircleCreationBadgeProgress[];
  earnedRequiredBadgeCount: number;
  requiredBadgeCount: number;
  /** Legacy contribution totals remain readable for audit, not eligibility. */
  validContributionCount: number;
  contributionDayCount: number;
  contributionScore: number;
  requiredContributionCount: number;
  requiredContributionDays: number;
  requiredContributionScore: number;
  baseQuota: number;
  bonusQuota: number;
  totalQuota: number;
  activeOwnedCount: number;
  remainingSlots: number;
  reason: string;
};

export const CIRCLE_CREATION_RULES = {
  maxOwned: 1,
  requiredBadges: CIRCLE_CREATION_BADGE_REQUIREMENTS,
} as const;

export type CircleRoleSummaryViewModel = {
  role: "owner" | "admin";
  label: string;
  description: string;
  permissions: string[];
  restrictions: string[];
};

export function circleRoleSummary(
  role: "owner" | "admin",
): CircleRoleSummaryViewModel {
  if (role === "owner") {
    return {
      role,
      label: "圈主",
      description: "负责圈子的长期方向、管理团队和成员安全。",
      permissions: [
        "维护圈子资料、规则与公告",
        "任命或移除圈子管理员",
        "管理成员、内容与圈内举报",
        "邀请成员接任圈主",
      ],
      restrictions: ["平台冻结与跨圈处罚仍由平台后台处理"],
    };
  }
  return {
    role,
    label: "圈子管理员",
    description: "协助圈主维护日常秩序和普通成员体验。",
    permissions: [
      "维护公告和圈内内容",
      "管理普通成员",
      "查看并处理圈内举报",
    ],
    restrictions: [
      "不能任命其他管理员",
      "不能移除圈主或管理员",
      "不能交接圈主或冻结圈子",
    ],
  };
}

const CONTRIBUTION_POINTS: Record<CircleContributionType, number> = {
  check_in: 1,
  approved_post: 3,
  valid_comment: 1,
};

const CONTRIBUTION_DAILY_LIMITS: Partial<Record<CircleContributionType, number>> = {
  check_in: 1,
  approved_post: 2,
  valid_comment: 3,
};

function dayKey(iso: string) {
  return iso.slice(0, 10);
}

export function isValidCircleContribution(state: MockStoreState, event: CircleContributionEvent) {
  if (event.revokedAt) return false;
  if (!event.entityId) return true;
  if (event.type === "approved_post") {
    if (state.deletedPostIds.includes(event.entityId)) return false;
    if ((state.removedCirclePostIds[event.circleSlug] ?? []).includes(event.entityId)) return false;
    const post = state.myPosts.find((item) => item.detailId === event.entityId);
    return !post || (post.auditStatus !== "hidden" && post.auditStatus !== "rejected");
  }
  if (event.type === "valid_comment") return !state.deletedCommentIds.includes(event.entityId);
  return true;
}

export function getValidCircleContributionEvents(state: MockStoreState, userId: string) {
  return state.circleContributionEvents.filter(
    (event) => event.userId === userId && isValidCircleContribution(state, event),
  );
}

export function getCircleContributionSummary(state: MockStoreState, userId: string) {
  const events = getValidCircleContributionEvents(state, userId);
  return {
    events,
    count: events.length,
    dayCount: new Set(events.map((event) => dayKey(event.occurredAt))).size,
    score: events.reduce((sum, event) => sum + event.points, 0),
  };
}

export function appendCircleContribution(
  state: MockStoreState,
  input: Omit<CircleContributionEvent, "id" | "points" | "occurredAt"> & { occurredAt?: string },
) {
  if (state.circleContributionEvents.some((event) => event.eventKey === input.eventKey)) return state.circleContributionEvents;

  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const day = dayKey(occurredAt);
  const todayEvents = state.circleContributionEvents.filter(
    (event) => event.userId === input.userId && dayKey(event.occurredAt) === day && !event.revokedAt,
  );
  const typeLimit = CONTRIBUTION_DAILY_LIMITS[input.type];
  if (typeLimit && todayEvents.filter((event) => event.type === input.type).length >= typeLimit) {
    return state.circleContributionEvents;
  }

  const usedPoints = todayEvents.reduce((sum, event) => sum + event.points, 0);
  const points = Math.min(CONTRIBUTION_POINTS[input.type], Math.max(0, 10 - usedPoints));
  if (points <= 0) return state.circleContributionEvents;

  const event: CircleContributionEvent = {
    ...input,
    id: `circle-contribution-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    points,
    occurredAt,
  };

  return [event, ...state.circleContributionEvents];
}

export function getCircleCreationEligibility(state: MockStoreState, userId: string): CircleCreationEligibility {
  const user = getAllUsers().find((item) => item.id === userId);
  const contribution = getCircleContributionSummary(state, userId);
  const approvedIdentityTypes = (user?.identityVerifications ?? [])
    .filter((item) => item.status === "approved" && !item.organizationId)
    .map((item) => item.type ?? "student");
  const studentIdentityVerified = approvedIdentityTypes.length
    ? approvedIdentityTypes.includes("student")
    : user?.campusAccessStatus === "approved";
  const campusIdentityVerified = studentIdentityVerified;
  const accountReady = user?.emailVerified ?? true;
  const authoredPosts = [...homeFeed, ...state.myPosts, ...state.functionPosts].filter(
    (item, index, rows) =>
      item.authorId === userId &&
      item.auditStatus !== "rejected" &&
      item.auditStatus !== "hidden" &&
      (!item.publicationState || item.publicationState === "published") &&
      !state.deletedPostIds.includes(item.detailId) &&
      rows.findIndex((candidate) => candidate.detailId === item.detailId) === index,
  );
  const authorByPost = new Map<string, string>([
    ...homeFeed,
    ...state.myPosts,
    ...state.functionPosts,
  ].map((item) => [item.detailId, item.authorId] as const));
  const qualifiedComments = state.myComments.filter(
    (comment) =>
      comment.authorId === userId &&
      !state.deletedCommentIds.includes(comment.id) &&
      authorByPost.get(comment.postId) !== userId,
  );
  const badgeRequirements = buildCircleCreationBadgeProgress({
    publishedPostCount: authoredPosts.length,
    qualifiedCommentCount: countQualifiedComments(
      qualifiedComments.map((comment) => ({
        body: comment.text,
        createdAt: comment.createdAtIso,
      })),
    ),
  });
  const earnedRequiredBadgeCount = badgeRequirements.filter(
    (requirement) => requirement.earned,
  ).length;
  const requiredBadgeCount = badgeRequirements.length;
  const contributorQualified = earnedRequiredBadgeCount === requiredBadgeCount;
  const bonusQuota = 0;
  const baseQuota = CIRCLE_CREATION_RULES.maxOwned;
  const allCircles = [...circles, ...state.createdCircles].filter(
    (circle, index, list) => list.findIndex((candidate) => candidate.slug === circle.slug) === index,
  );
  const activeOwnedCount = allCircles.filter(
    (circle) =>
      circle.ownerId === userId &&
      circle.lifecycleStatus !== "archived" &&
      (["pending", "approved"] as AuditStatus[]).includes(circle.auditStatus),
  ).length;
  const totalQuota = baseQuota + bonusQuota;
  const remainingSlots = Math.max(0, totalQuota - activeOwnedCount);
  const qualified = studentIdentityVerified && contributorQualified;
  const canCreate = qualified && remainingSlots > 0;
  const reason = !studentIdentityVerified
      ? "创建圈子需要完成有效的在校生身份认证。"
      : !contributorQualified
        ? `还需获得：${badgeRequirements.filter((item) => !item.earned).map((item) => `「${item.name}」`).join("、")}。`
      : remainingSlots <= 0
        ? "每位用户最多创建 1 个圈子，当前名额已使用。"
        : "已具备圈子发起资格。";

  return {
    canCreate,
    accountReady,
    studentIdentityVerified,
    campusIdentityVerified,
    contributorQualified,
    badgeRequirements,
    earnedRequiredBadgeCount,
    requiredBadgeCount,
    validContributionCount: contribution.count,
    contributionDayCount: contribution.dayCount,
    contributionScore: contribution.score,
    requiredContributionCount: 0,
    requiredContributionDays: 0,
    requiredContributionScore: 0,
    baseQuota,
    bonusQuota,
    totalQuota,
    activeOwnedCount,
    remainingSlots,
    reason,
  };
}

export function getPendingOwnershipInvitations(state: MockStoreState, userId: string) {
  return state.circleOwnershipInvitations.filter(
    (invitation) => invitation.candidateUserId === userId && invitation.status === "pending",
  );
}
