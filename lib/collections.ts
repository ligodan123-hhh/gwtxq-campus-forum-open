import type { MembershipTier } from "@/lib/membership";

export type CollectionFolderViewModel = {
  id: string;
  name: string;
  position: number;
  postIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type CollectionFoldersViewModel = {
  membershipTier: MembershipTier;
  limit: number;
  items: CollectionFolderViewModel[];
};
