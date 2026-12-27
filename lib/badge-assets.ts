export type BadgeAssetScale = "small" | "medium" | "large" | "detail";

export type BadgeAssetSet = {
  small: string;
  medium: string;
  large: string;
  detail: string;
};

const v2 = (badgeId: string): BadgeAssetSet => ({
  small: `/badges/v2/${badgeId}/icon-small.svg`,
  medium: `/badges/v2/${badgeId}/icon-64.webp`,
  large: `/badges/v2/${badgeId}/icon-128.webp`,
  detail: `/badges/v2/${badgeId}/icon-256.webp`,
});

export const BADGE_V2_ASSETS = {
  "campus-identity": v2("campus-identity"),
  "alumni-identity": v2("alumni-identity"),
  "staff-identity": v2("staff-identity"),
  "organization-verified": v2("organization-verified"),
  "circle-owner": v2("circle-owner"),
  "circle-admin": v2("circle-admin"),
  "community-collaborator": v2("community-collaborator"),
  "staff-admin": v2("staff-admin"),
  "content-reviewer": v2("content-reviewer"),
  "circle-create-access": v2("circle-create-access"),
  "circle-extra-slot": v2("circle-extra-slot"),
  "first-post": v2("first-post"),
  "first-reply": v2("first-reply"),
  "first-help": v2("first-help"),
  "campus-regular": v2("campus-regular"),
  "seven-days": v2("seven-days"),
  "warm-commenter": v2("warm-commenter"),
  "campus-recorder": v2("campus-recorder"),
  "trusted-seller": v2("trusted-seller"),
  "errand-helper": v2("errand-helper"),
  "lost-guardian": v2("lost-guardian"),
  "skills-expert": v2("skills-expert"),
  "buddy-reliable": v2("buddy-reliable"),
  "treehole-echo": v2("treehole-echo"),
  "circle-builder": v2("circle-builder"),
  "quality-contributor": v2("quality-contributor"),
  "founding-member": v2("founding-member"),
} as const satisfies Record<string, BadgeAssetSet>;

export type BadgeAssetId = keyof typeof BADGE_V2_ASSETS;

const LEGACY_BADGE_ASSET_PATHS: Partial<Record<BadgeAssetId, string>> = {
  "campus-identity": "/badges/identity/campus-identity.svg",
  "trusted-seller": "/badges/growth/trusted-seller.svg",
  "errand-helper": "/badges/growth/errand-helper.svg",
  "lost-guardian": "/badges/growth/lost-guardian.svg",
  "skills-expert": "/badges/growth/skills-expert.svg",
  "buddy-reliable": "/badges/growth/buddy-reliable.svg",
  "treehole-echo": "/badges/growth/treehole-echo.svg",
  "circle-builder": "/badges/growth/circle-builder.svg",
  "campus-recorder": "/badges/growth/campus-recorder.svg",
  "campus-regular": "/badges/growth/campus-regular.svg",
  "seven-days": "/badges/growth/seven-days.svg",
  "warm-commenter": "/badges/growth/warm-commenter.svg",
  "first-post": "/badges/achievement/first-post.svg",
  "first-reply": "/badges/achievement/first-reply.svg",
  "first-help": "/badges/achievement/first-help.svg",
  "circle-owner": "/badges/role/circle-owner.svg",
  "circle-admin": "/badges/role/circle-admin.svg",
  "community-collaborator": "/badges/role/community-collaborator.svg",
};

export const LEVELLED_BADGE_IDS = new Set<BadgeAssetId>([
  "campus-regular",
  "seven-days",
  "warm-commenter",
  "campus-recorder",
  "treehole-echo",
  "circle-builder",
  "trusted-seller",
  "errand-helper",
  "lost-guardian",
  "skills-expert",
  "buddy-reliable",
]);

export function getBadgeAssetSet(badgeId: string) {
  return BADGE_V2_ASSETS[badgeId as BadgeAssetId] ?? null;
}

export function getBadgeAssetPath(
  badgeId: string,
  scale: BadgeAssetScale = "medium",
) {
  const asset = getBadgeAssetSet(badgeId);
  return asset?.[scale] ?? LEGACY_BADGE_ASSET_PATHS[badgeId as BadgeAssetId] ?? null;
}

export function badgeSupportsLevels(badgeId: string) {
  return LEVELLED_BADGE_IDS.has(badgeId as BadgeAssetId);
}
