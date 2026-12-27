export type CampusAccessStatus =
  | "unverified"
  | "pending"
  | "needs_changes"
  | "approved"
  | "rejected"
  | "revoked";

export type PublicIdentityStatus = "unverified" | "pending" | "verified";

export type VerificationMethod =
  | "campus_email"
  | "manual_document"
  | "school_sso"
  | "chsi_manual";

export type CapabilityRequirement = "account" | "campus_verified";

export const CAPABILITY_KEYS = [
  "daily.publish",
  "circle.publish",
  "market.publish",
  "errand.publish",
  "skills.publish",
  "buddy.publish",
  "lost.publish",
  "treehole.publish",
  "circle.create",
  "media.upload",
] as const;

export type CapabilityKey = (typeof CAPABILITY_KEYS)[number];

export type CampusCapabilities = {
  canManageAccount: boolean;
  canBrowsePublic: boolean;
  canPublishLimitedDaily: boolean;
  canPublishMedia: boolean;
  canInteract: boolean;
  canUseCircles: boolean;
  canUseMessages: boolean;
  canGrowBadges: boolean;
  isCampusMember: boolean;
};

/**
 * Account access and campus identity are intentionally separate. Email-verified
 * accounts can use the community; campus approval adds a trust signal.
 */
export function getCampusCapabilities(input: {
  emailVerified: boolean;
  campusAccessStatus?: CampusAccessStatus | null;
}): CampusCapabilities {
  const accountReady = input.emailVerified;
  const approved = accountReady && input.campusAccessStatus === "approved";

  return {
    canManageAccount: true,
    canBrowsePublic: accountReady,
    canPublishLimitedDaily: accountReady,
    canPublishMedia: accountReady,
    canInteract: accountReady,
    canUseCircles: accountReady,
    canUseMessages: accountReady,
    canGrowBadges: accountReady,
    isCampusMember: approved,
  };
}

export function publicIdentityStatus(
  status?: CampusAccessStatus | null,
): PublicIdentityStatus {
  if (status === "approved") return "verified";
  if (status === "pending") return "pending";
  return "unverified";
}

export function campusStatusLabel(status?: CampusAccessStatus | null) {
  if (status === "approved") return "身份已认证";
  if (status === "pending") return "认证审核中";
  if (status === "needs_changes") return "认证材料待补充";
  if (status === "rejected") return "认证未通过";
  if (status === "revoked") return "认证已撤销";
  return "身份待认证";
}

/** @deprecated Campus identity no longer blocks whole sections of the app. */
export function isRestrictedCampusPath(_pathname: string) {
  return false;
}

export const LIMITED_DAILY_POST_LIMIT = 2;
export const LIMITED_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const LIMITED_DAILY_MAX_LENGTH = 1_000;

export function containsRestrictedContact(value: string) {
  return /(https?:\/\/|www\.|(?:微信|vx|v信|qq|企鹅)\s*[:：]?\s*[a-z0-9_-]{5,}|1[3-9]\d{9})/i.test(
    value,
  );
}
