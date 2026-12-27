export const MODERATION_TARGET_TYPES = [
  "post",
  "comment",
  "message",
  "user",
  "circle",
  "organization",
  "transaction",
] as const;

export type ModerationTargetType = (typeof MODERATION_TARGET_TYPES)[number];
export type ModerationCaseStatus =
  | "open"
  | "in_review"
  | "actioned"
  | "no_violation";
export type ModerationActionType =
  | "content_hide"
  | "content_remove"
  | "user_warning"
  | "posting_restrict"
  | "dm_restrict"
  | "account_suspend"
  | "circle_freeze"
  | "organization_freeze";
export type ModerationActionStatus = "active" | "revoked" | "expired";
export type ModerationAppealStatus =
  | "submitted"
  | "in_review"
  | "upheld"
  | "adjusted"
  | "overturned";

export type ModerationCapability =
  | "content.publish"
  | "content.edit"
  | "comment.publish"
  | "message.send"
  | "conversation.create"
  | "circle.create"
  | "circle.manage"
  | "circle.join"
  | "activity.publish"
  | "activity.signup"
  | "activity.manage"
  | "workflow.create"
  | "workflow.resolve"
  | "social.interact"
  | "profile.public_update"
  | "profile.private_update"
  | "media.upload";

export type ModerationTargetSnapshot = {
  title: string;
  excerpt?: string;
  ownerId?: string | null;
  authorName?: string;
  circleName?: string;
  createdAt?: string;
  [key: string]: unknown;
};

export type ModerationCaseViewModel = {
  id: string;
  source: "report" | "staff_review";
  targetType: ModerationTargetType;
  targetId: string;
  targetOwnerId: string | null;
  targetTitle: string;
  status: ModerationCaseStatus;
  assignedTo: string | null;
  assignedToName?: string | null;
  snapshot: ModerationTargetSnapshot;
  reportCount: number;
  version: number;
  firstReportedAt: string;
  lastReportedAt: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ModerationActionViewModel = {
  id: string;
  caseId: string | null;
  supersedesActionId: string | null;
  targetType: ModerationTargetType;
  targetId: string;
  subjectUserId: string | null;
  actionType: ModerationActionType;
  status: ModerationActionStatus;
  reasonCode: ModerationReasonCode;
  userMessage: string;
  startsAt: string;
  expiresAt: string | null;
  createdBy: string;
  revokedAt: string | null;
  revokeReason: string;
  createdAt: string;
  appealEligible: boolean;
  appealDeadline: string | null;
};

export type AppealViewModel = {
  id: string;
  actionId: string;
  appellantId: string;
  statement: string;
  status: ModerationAppealStatus;
  reviewerId: string | null;
  decisionNote: string;
  submittedAt: string;
  decidedAt: string | null;
  action: ModerationActionViewModel;
};

export type EffectiveRestrictionSummary = {
  suspended: boolean;
  postingRestricted: boolean;
  dmRestricted: boolean;
  actions: ModerationActionViewModel[];
};

export const MODERATION_REASON_CODES = [
  "spam",
  "harassment",
  "fraud",
  "privacy",
  "unsafe_transaction",
  "impersonation",
  "illegal_or_harmful",
  "other",
] as const;

export type ModerationReasonCode = (typeof MODERATION_REASON_CODES)[number];

export const moderationReasonLabels: Record<ModerationReasonCode, string> = {
  spam: "垃圾信息或恶意刷屏",
  harassment: "骚扰、侮辱或人身攻击",
  fraud: "疑似欺诈或虚假信息",
  privacy: "泄露隐私或个人信息",
  unsafe_transaction: "不安全交易或协作风险",
  impersonation: "冒充他人或身份误导",
  illegal_or_harmful: "违法或其他有害内容",
  other: "其他违反社区规范的行为",
};

export const moderationActionLabels: Record<ModerationActionType, string> = {
  content_hide: "内容展示受限",
  content_remove: "内容已下架",
  user_warning: "账号警告",
  posting_restrict: "限制发布",
  dm_restrict: "限制私信",
  account_suspend: "停用账号",
  circle_freeze: "冻结圈子",
  organization_freeze: "冻结组织",
};

export const moderationCaseStatusLabels: Record<ModerationCaseStatus, string> = {
  open: "待处理",
  in_review: "处理中",
  actioned: "已处置",
  no_violation: "未发现违规",
};

export const appealStatusLabels: Record<ModerationAppealStatus, string> = {
  submitted: "等待申诉处理",
  in_review: "等待申诉处理",
  upheld: "申诉结果：维持原决定",
  adjusted: "申诉结果：已调整",
  overturned: "申诉结果：已撤销",
};

export const APPEALABLE_ACTIONS = new Set<ModerationActionType>([
  "content_hide",
  "content_remove",
  "posting_restrict",
  "dm_restrict",
  "account_suspend",
  "circle_freeze",
  "organization_freeze",
]);

export const APPEAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1_000;

export function getAppealDeadline(createdAt: Date | string) {
  return new Date(new Date(createdAt).getTime() + APPEAL_WINDOW_MS);
}

export function isActionActive(
  action: Pick<ModerationActionViewModel, "status" | "startsAt" | "expiresAt">,
  now = new Date(),
) {
  return (
    action.status === "active" &&
    new Date(action.startsAt) <= now &&
    (!action.expiresAt || new Date(action.expiresAt) > now)
  );
}

export function canAppealAction(
  action: Pick<ModerationActionViewModel, "actionType" | "createdAt" | "status">,
  now = new Date(),
) {
  return (
    APPEALABLE_ACTIONS.has(action.actionType) &&
    action.status !== "revoked" &&
    getAppealDeadline(action.createdAt) > now
  );
}
