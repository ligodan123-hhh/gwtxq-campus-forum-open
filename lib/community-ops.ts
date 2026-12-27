export type ContentOperationSlot =
  | "home_featured"
  | "circle_pinned"
  | "recommended";

export type AccountDesignationType =
  | "platform_official"
  | "verified_creator"
  | "campus_institution";

export const contentOperationSlotLabels: Record<ContentOperationSlot, string> = {
  home_featured: "首页推荐位",
  circle_pinned: "圈子置顶",
  recommended: "普通运营推荐",
};

export const accountDesignationLabels: Record<AccountDesignationType, string> = {
  platform_official: "平台官方",
  verified_creator: "认证创作者",
  campus_institution: "校园机构认证",
};

export type ContentOperationViewModel = {
  id: string;
  postId: string;
  circleId: string | null;
  slot: ContentOperationSlot;
  reason: string;
  weight: number;
  status: "active" | "withdrawn";
  startsAt: string;
  endsAt: string | null;
  createdAt: string;
  // joined lightweight post info for admin display
  postTitle: string | null;
  postAuthorHandle: string | null;
};

export type AccountDesignationViewModel = {
  id: string;
  userId: string;
  userHandle: string | null;
  userNickname: string | null;
  type: AccountDesignationType;
  reason: string;
  status: "active" | "withdrawn";
  startsAt: string;
  endsAt: string | null;
  createdAt: string;
};

export type DistributionGrantViewModel = {
  id: string;
  userId: string;
  userHandle: string | null;
  userNickname: string | null;
  reason: string;
  boostCap: number;
  status: "active" | "withdrawn";
  startsAt: string;
  endsAt: string | null;
  createdAt: string;
};
