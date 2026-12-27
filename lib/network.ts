import type { CampusAccessStatus } from "@/lib/campus-capabilities";
import type { IdentityMarkViewModel } from "@/lib/identity-recognition";

export type NetworkReasonKey = "mutual" | "circle" | "active";

export type NetworkRecommendation = {
  userId: string;
  handle: string;
  nickname: string;
  initials: string;
  bio: string;
  college: string;
  major: string | null;
  year: string;
  campusVerified: boolean;
  reason: string;
  reasonKey: NetworkReasonKey;
  metric: number;
  stats: { posts: number; followers: number };
  viewer: { following: boolean };
};

export type NetworkRecommendations = {
  mutual: NetworkRecommendation[];
  circle: NetworkRecommendation[];
  active: NetworkRecommendation[];
  followingCount: number;
};

export type NetworkContactRelationship = "following" | "mutual";

export type NetworkContactViewModel = {
  accountId: string | null;
  userId: string;
  handle: string;
  nickname: string;
  displayName: string;
  remarkName: string;
  initials: string;
  bio: string;
  avatarUrl: string | null;
  identityStatus: CampusAccessStatus;
  identityMark: IdentityMarkViewModel | null;
  relationship: NetworkContactRelationship;
  pinned: boolean;
  sortName: string;
  conversationId: string | null;
};

export type NetworkContactPreference = {
  userId: string;
  remarkName: string;
  pinned: boolean;
};

const contactCollator = new Intl.Collator("zh-CN-u-co-pinyin", {
  sensitivity: "base",
  numeric: true,
});

export function sortNetworkContacts(items: NetworkContactViewModel[]) {
  return [...items].sort(
    (left, right) =>
      Number(right.pinned) - Number(left.pinned) ||
      contactCollator.compare(left.sortName, right.sortName) ||
      contactCollator.compare(left.handle, right.handle),
  );
}

export function filterNetworkContacts(
  items: NetworkContactViewModel[],
  query: string,
) {
  const keyword = query.trim().toLocaleLowerCase("zh-CN");
  if (!keyword) return sortNetworkContacts(items);
  return sortNetworkContacts(
    items.filter((item) =>
      [item.remarkName, item.nickname, item.handle]
        .join(" ")
        .toLocaleLowerCase("zh-CN")
        .includes(keyword),
    ),
  );
}
