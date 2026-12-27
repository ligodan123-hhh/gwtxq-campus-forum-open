import type { AccountActorViewModel } from "@/lib/community-accounts";
import type { AuditStatus } from "@/lib/mock-data";
import type { PublishType } from "@/lib/publish-definitions";
export {
  isoToShanghaiLocalInput,
  shanghaiLocalInputToIso,
} from "@/lib/campus-time";

export type PublicationState = "draft" | "scheduled" | "published" | "stopped";
export type PublishVisibility = "public" | "followers" | "private";
export type CommentPermission = "everyone" | "contacts" | "off";
export type ContentDisclosure =
  | "original"
  | "repost"
  | "ai_assisted"
  | "ai_generated";

export type PublishDraftViewModel = {
  id: string;
  type: Exclude<PublishType, "create-circle">;
  actingAccountId: string | null;
  title: string;
  body: string;
  tags: string[];
  mediaIds: string[];
  coverMediaId: string | null;
  campusPlaceId: string | null;
  locationLabel: string;
  visibility: "public" | "followers" | "private";
  commentPermission: CommentPermission;
  contentDisclosure: ContentDisclosure;
  sourceNote: string;
  scheduledAt: string | null;
  coauthorAccountIds: string[];
  updatedAt: string;
};

export type CoauthorInvitation = {
  postId: string;
  account: AccountActorViewModel;
  status: "pending" | "accepted" | "declined" | "left" | "cancelled";
  invitedAt: string;
  respondedAt: string | null;
};

export type CreationAnalyticsViewModel = {
  postId: string;
  impressions: number;
  opens: number;
  comments: number;
  likes: number;
  saves: number;
};

export type ManagedPublicationStatus = {
  publicationState: PublicationState;
  auditStatus: AuditStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
};

export const COMMENT_PERMISSION_OPTIONS: Array<{
  value: CommentPermission;
  label: string;
}> = [
  { value: "everyone", label: "所有人可评论" },
  { value: "contacts", label: "仅互相关注可评论" },
  { value: "off", label: "关闭评论" },
];

export const CONTENT_DISCLOSURE_OPTIONS: Array<{
  value: ContentDisclosure;
  label: string;
  sourceRequired: boolean;
}> = [
  { value: "original", label: "原创", sourceRequired: false },
  { value: "repost", label: "转载", sourceRequired: true },
  { value: "ai_assisted", label: "AI 辅助", sourceRequired: false },
  { value: "ai_generated", label: "AI 生成", sourceRequired: false },
];

export const NON_SCHEDULABLE_TYPES = new Set<PublishType>([
  "market",
  "errand",
  "lost",
]);

export const MAX_COAUTHORS = 3;
export const MIN_SCHEDULE_LEAD_MS = 10 * 60_000;
export const MAX_SCHEDULE_LEAD_MS = 30 * 24 * 60 * 60_000;

const visibilityLabels: Record<PublishVisibility, string> = {
  public: "公开",
  followers: "关注者可见",
  private: "仅自己可见",
};

const commentPermissionLabels = Object.fromEntries(
  COMMENT_PERMISSION_OPTIONS.map((item) => [item.value, item.label]),
) as Record<CommentPermission, string>;

const disclosureLabels = Object.fromEntries(
  CONTENT_DISCLOSURE_OPTIONS.map((item) => [item.value, item.label]),
) as Record<ContentDisclosure, string>;

export function publishingOptionsSummary(input: {
  visibility: PublishVisibility;
  commentPermission: CommentPermission;
  contentDisclosure: ContentDisclosure;
  scheduledAt: string;
  locationLabel?: string;
  coauthorCount?: number;
}) {
  const items = [
    visibilityLabels[input.visibility],
    commentPermissionLabels[input.commentPermission],
    input.scheduledAt
      ? `${input.scheduledAt.replace("T", " ")} 发布`
      : "立即发布",
  ];
  if (input.contentDisclosure !== "original") {
    items.push(disclosureLabels[input.contentDisclosure]);
  }
  if (input.locationLabel?.trim()) items.push("已添加地点");
  if (input.coauthorCount) items.push(`${input.coauthorCount} 位共同创作者`);
  return items.join(" · ");
}

export function hasCustomPublishingOptions(input: {
  visibility: PublishVisibility;
  commentPermission: CommentPermission;
  contentDisclosure: ContentDisclosure;
  sourceNote?: string;
  locationLabel?: string;
  scheduledAt?: string;
  coauthorCount?: number;
}) {
  return Boolean(
    input.visibility !== "public" ||
      input.commentPermission !== "everyone" ||
      input.contentDisclosure !== "original" ||
      input.sourceNote?.trim() ||
      input.locationLabel?.trim() ||
      input.scheduledAt ||
      input.coauthorCount,
  );
}

export function validateScheduledAt(input: {
  type: PublishType;
  scheduledAt?: string | null;
  now?: Date;
}) {
  if (!input.scheduledAt) return { valid: true as const, date: null };
  if (NON_SCHEDULABLE_TYPES.has(input.type))
    return {
      valid: false as const,
      code: "schedule_not_supported",
      message: "二手、跑腿和失物内容具有时效性，只支持立即发布。",
    };
  const date = new Date(input.scheduledAt);
  if (Number.isNaN(date.getTime()))
    return {
      valid: false as const,
      code: "schedule_invalid",
      message: "定时发布时间无效。",
    };
  const lead = date.getTime() - (input.now ?? new Date()).getTime();
  if (lead < MIN_SCHEDULE_LEAD_MS)
    return {
      valid: false as const,
      code: "schedule_too_soon",
      message: "定时发布至少需要提前 10 分钟。",
    };
  if (lead > MAX_SCHEDULE_LEAD_MS)
    return {
      valid: false as const,
      code: "schedule_too_late",
      message: "定时发布最多可以安排到 30 天后。",
    };
  return { valid: true as const, date };
}
