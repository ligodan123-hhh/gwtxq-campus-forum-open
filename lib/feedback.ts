export type FeedbackCategory =
  | "bug"
  | "ux"
  | "suggestion"
  | "content"
  | "other";

export type FeedbackStatus = "open" | "in_progress" | "resolved";

export type FeedbackPriority = "low" | "normal" | "high";

export type FeedbackEventType =
  | "create"
  | "note"
  | "reply"
  | "status"
  | "priority"
  | "assign";

export const feedbackCategoryLabels: Record<FeedbackCategory, string> = {
  bug: "问题 / Bug",
  ux: "使用体验",
  suggestion: "功能建议",
  content: "内容 / 其他",
  other: "其他",
};

export const feedbackCategoryOrder: FeedbackCategory[] = [
  "bug",
  "ux",
  "suggestion",
  "content",
  "other",
];

export const feedbackStatusLabels: Record<FeedbackStatus, string> = {
  open: "待处理",
  in_progress: "处理中",
  resolved: "已解决",
};

export const feedbackPriorityLabels: Record<FeedbackPriority, string> = {
  low: "低",
  normal: "普通",
  high: "高",
};

export type FeedbackEventViewModel = {
  id: string;
  type: FeedbackEventType;
  body: string | null;
  fromValue: string | null;
  toValue: string | null;
  actorStaffName: string | null;
  createdAt: string;
};

export type FeedbackListItemViewModel = {
  id: string;
  category: FeedbackCategory;
  body: string;
  path: string | null;
  release: string | null;
  context: Record<string, string>;
  hasMedia: boolean;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  assigneeStaffName: string | null;
  userReply: string | null;
  reporter: {
    id: string;
    handle: string;
    displayName: string;
  } | null;
  createdAt: string;
  updatedAt: string;
};

export type FeedbackDetailViewModel = FeedbackListItemViewModel & {
  events: FeedbackEventViewModel[];
};

export type MyFeedbackViewModel = {
  id: string;
  category: FeedbackCategory;
  body: string;
  status: FeedbackStatus;
  userReply: string | null;
  userRepliedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
