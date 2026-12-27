export type ReportTargetType =
  | "post"
  | "comment"
  | "user"
  | "message"
  | "circle"
  | "organization"
  | "transaction";

export type ReportStatus =
  | "received"
  | "in_review"
  | "resolved"
  | "dismissed";

export type ReportRecordViewModel = {
  id: string;
  caseId: string | null;
  targetType: ReportTargetType;
  targetId: string;
  targetTitle: string;
  reason: string;
  detail: string;
  targetSnapshot: Record<string, unknown>;
  status: ReportStatus;
  handlingNote: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

export const reportStatusLabels: Record<ReportStatus, string> = {
  received: "已收到",
  in_review: "处理中",
  resolved: "已处理",
  dismissed: "未发现违规",
};

export const reportTargetLabels: Record<ReportTargetType, string> = {
  post: "帖子",
  comment: "评论",
  user: "用户",
  message: "消息",
  circle: "圈子",
  organization: "校园组织",
  transaction: "协作事项",
};
