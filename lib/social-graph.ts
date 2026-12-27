import type { IdentityMarkViewModel } from "@/lib/identity-recognition";
import type { RelationshipState } from "@/lib/relationships";

export type SocialGraphListType = "following" | "followers";
export type SocialGraphListVisibility = "public" | "followers" | "private";

export function resolveSocialGraphListVisibility(
  privacy: Record<string, unknown>,
  type: SocialGraphListType,
): SocialGraphListVisibility {
  const value = privacy[
    type === "following" ? "followingListVisibility" : "followerListVisibility"
  ];
  if (value === "public" || value === "followers" || value === "private") {
    return value;
  }

  const legacyCountVisible = privacy[
    type === "following" ? "showFollowingCount" : "showFollowerCount"
  ];
  return legacyCountVisible === false ? "private" : "public";
}

export function canViewSocialGraphList(input: {
  privacy: Record<string, unknown>;
  type: SocialGraphListType;
  owner: boolean;
  following: boolean;
}) {
  if (input.owner) return true;
  const visibility = resolveSocialGraphListVisibility(input.privacy, input.type);
  return visibility === "public" || (visibility === "followers" && input.following);
}

export type SocialGraphPersonViewModel = {
  userId: string;
  nickname: string;
  initials: string;
  handle: string;
  bio: string;
  avatarUrl: string | null;
  identityMark: IdentityMarkViewModel | null;
  relationship: RelationshipState;
  following: boolean;
  followsYou: boolean;
  canMessage: boolean;
};

export type SocialGraphListViewModel = {
  type: SocialGraphListType;
  ownerUserId: string;
  items: SocialGraphPersonViewModel[];
};
