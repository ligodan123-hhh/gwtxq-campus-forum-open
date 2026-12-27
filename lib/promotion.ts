export const PROMOTION_STATUSES = [
  "draft",
  "pending_review",
  "approved",
  "active",
  "paused",
  "completed",
  "rejected",
  "cancelled",
] as const;

export type PromotionStatus = (typeof PROMOTION_STATUSES)[number];

export type PromotionTargeting = {
  campus?: string;
  topics?: string[];
  interests?: string[];
};

export type PromotionCreditBalance = {
  available: number;
  reserved: number;
  consumed: number;
  purchasedAvailable: number;
  subscriptionAvailable: number;
};

export type PromotionCampaignViewModel = {
  id: string;
  postId: string;
  postTitle: string;
  status: PromotionStatus;
  requestedImpressions: number;
  reservedImpressions: number;
  deliveredImpressions: number;
  releasedImpressions: number;
  targeting: PromotionTargeting;
  reviewNote: string;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
};
