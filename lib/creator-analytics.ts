import type { MembershipTier } from "@/lib/membership";

export type CreatorContentMetric = {
  postId: string;
  title: string;
  publicationState: string;
  auditStatus: string;
  publishedAt: string | null;
  impressions: number;
  opens: number;
  comments: number;
  likes: number;
  saves: number;
};

export type CreatorAnalyticsViewModel = {
  membershipTier: MembershipTier;
  canCompare: boolean;
  canExport: boolean;
  totals: Omit<CreatorContentMetric, "postId" | "title" | "publicationState" | "auditStatus" | "publishedAt">;
  items: CreatorContentMetric[];
};
