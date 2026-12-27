export type ModerationReviewMedia = {
  id: string;
  ownerType: "post" | "comment";
  ownerId: string;
  thumbnailUrl: string | null;
  detailUrl: string | null;
  mimeType: string;
  width: number | null;
  height: number | null;
  position: number;
};

export type ModerationReviewComment = {
  id: string;
  parentId: string | null;
  author: {
    id: string;
    nickname: string;
    handle: string;
  };
  body: string;
  auditStatus: string;
  moderationVisibility: string;
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  deletedAt: string | null;
  createdAt: string;
  media: ModerationReviewMedia[];
  isReviewTarget: boolean;
};

export type ModerationReviewContextViewModel = {
  target: {
    targetType: "post" | "comment";
    targetId: string;
    postId: string;
    title: string;
    body: string;
    createdAt: string;
    updatedAt: string;
    deletedAt: string | null;
    auditStatus: string;
    moderationVisibility: string;
    riskLevel: "LOW" | "MEDIUM" | "HIGH";
    riskScore: number;
    riskReasonCodes: string[];
    author: {
      id: string;
      nickname: string;
      handle: string;
      campusAccessStatus: string;
      lifecycleStatus: string;
      joinedAt: string;
    };
  };
  parentPost: {
    id: string;
    title: string;
    body: string;
    auditStatus: string;
    moderationVisibility: string;
    deletedAt: string | null;
  } | null;
  media: ModerationReviewMedia[];
  comments: {
    items: ModerationReviewComment[];
    total: number;
    truncated: boolean;
  };
  reports: Array<{
    id: string;
    reason: string;
    detail: string;
    status: string;
    createdAt: string;
  }>;
  automatedRiskHistory: Array<{
    id: string;
    riskLevel: "LOW" | "MEDIUM" | "HIGH";
    riskScore: number;
    visibility: string;
    reasonCodes: string[];
    evaluator: string;
    materialEdit: boolean;
    createdAt: string;
  }>;
  authorGovernance: {
    activeRestrictionCount: number;
    priorCaseCount: number;
    recentActions: Array<{
      id: string;
      actionType: string;
      status: string;
      createdAt: string;
    }>;
  };
};
