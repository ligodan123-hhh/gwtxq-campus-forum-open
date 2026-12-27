export const MEMBERSHIP_TIERS = ["free", "plus", "pro"] as const;

export type MembershipTier = (typeof MEMBERSHIP_TIERS)[number];

export type MembershipLimits = {
  draftLimit: number;
  collectionFolderLimit: number;
  /** @deprecated Circle creation is trust-gated and capped at one per user. */
  circleBonus: number;
  themeLevel: "standard" | "plus" | "all";
  contentComparison: boolean;
  reportExport: boolean;
  thirdPartyAds: "standard" | "reduced" | "hidden";
  sitePromotionDailyLimit: number;
  monthlyPromotionCredits: number;
};

export type MembershipViewModel = {
  tier: MembershipTier;
  label: string;
  active: boolean;
  expiresAt: string | null;
  limits: MembershipLimits;
};

export type MembershipSubscriptionViewModel = {
  id: string;
  tier: Exclude<MembershipTier, "free">;
  status: "active" | "cancelled";
  renews: boolean;
  currentPeriodEnd: string;
};

export const MEMBERSHIP_LIMITS: Record<MembershipTier, MembershipLimits> = {
  free: {
    draftLimit: 30,
    collectionFolderLimit: 5,
    circleBonus: 0,
    themeLevel: "standard",
    contentComparison: false,
    reportExport: false,
    thirdPartyAds: "standard",
    sitePromotionDailyLimit: 3,
    monthlyPromotionCredits: 0,
  },
  plus: {
    draftLimit: 200,
    collectionFolderLimit: 30,
    circleBonus: 0,
    themeLevel: "plus",
    contentComparison: true,
    reportExport: false,
    thirdPartyAds: "reduced",
    sitePromotionDailyLimit: 2,
    monthlyPromotionCredits: 0,
  },
  pro: {
    draftLimit: 500,
    collectionFolderLimit: 100,
    circleBonus: 0,
    themeLevel: "all",
    contentComparison: true,
    reportExport: true,
    thirdPartyAds: "hidden",
    sitePromotionDailyLimit: 1,
    monthlyPromotionCredits: 1_000,
  },
};

export function membershipLabel(tier: MembershipTier) {
  if (tier === "pro") return "Pro";
  if (tier === "plus") return "Plus";
  return "免费用户";
}

export function membershipView(
  tier: MembershipTier,
  expiresAt: string | null = null,
): MembershipViewModel {
  return {
    tier,
    label: membershipLabel(tier),
    active: tier !== "free",
    expiresAt,
    limits: MEMBERSHIP_LIMITS[tier],
  };
}
