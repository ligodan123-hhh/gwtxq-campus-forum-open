import type { IdentityMarkViewModel } from "@/lib/identity-recognition";

export type CommunityAccountKind = "person" | "entity";
export type EntityAccountRole = "owner" | "admin" | "editor";

export type AccountActorViewModel = {
  id: string;
  kind: CommunityAccountKind;
  subjectId: string;
  handle: string;
  displayName: string;
  initials: string;
  avatarUrl: string | null;
  profileHref: string;
  identityMark: IdentityMarkViewModel | null;
  role: "self" | EntityAccountRole;
  canPublish: boolean;
  canManageInbox: boolean;
};

export type CommunityAccountViewModel = Omit<
  AccountActorViewModel,
  "role" | "canPublish" | "canManageInbox"
> & {
  bio: string;
  coverUrl: string | null;
  followerCount: number;
  followingCount: number;
  postCount: number;
  viewer: {
    following: boolean;
    blocked: boolean;
    role: "visitor" | "self" | EntityAccountRole;
    canPublish: boolean;
    canManageInbox: boolean;
  };
};
