export const AD_PLACEMENTS = [
  "feed",
  "search",
  "circle",
  "activity",
  "market",
] as const;

export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export type PlacementType = "ORGANIC" | "SPONSORED";

export type SponsoredPlacementViewModel = {
  placementType: "SPONSORED";
  placementId: string;
  creativeId: string;
  campaignId: string;
  placement: AdPlacement;
  label: "赞助" | "推广";
  title: string;
  body: string;
  postId: string | null;
  reason: string;
};
