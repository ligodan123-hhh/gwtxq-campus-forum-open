/**
 * Server row shapes for the endpoints the app consumes.
 *
 * `/api/feed`, `/api/posts/[id]` and the profile/circle post lists return raw
 * domain rows (`id`, `author.nickname`, `stats.likes`, ...), *not* the web's
 * `ContentViewModel`. The web client normalizes them on its side in
 * `lib/community/server-feed-normalizer.ts`; the app therefore needs the same
 * step, and these types exist so that mapping is type-checked rather than
 * guessed. Declaring `contentId` here would be wrong — the server never sends it.
 */

import type { AuthorViewModel, MessageViewModel, ProfileViewModel } from "./types";

export type ServerAuthor = {
  id: string;
  handle?: string;
  nickname: string;
  initials: string;
  avatarUrl: string | null;
  campusVerified: boolean;
  campusAccessStatus?: string;
  following: boolean;
  subjectType?: "user" | "organization";
  profileHref?: string;
  identityMark?: AuthorViewModel["identityMark"];
  primaryBadge?: AuthorViewModel["primaryBadge"];
  communityRole?: AuthorViewModel["communityRole"];
  designations?: string[];
};

export type ServerRemoteMedia = {
  id?: string;
  mediaId?: string;
  url?: string;
  publicUrl?: string | null;
  width?: number | null;
  height?: number | null;
  alt?: string | null;
};

export type ServerMessage = Omit<MessageViewModel, "media"> & {
  media?: Array<ServerRemoteMedia & { id: string; mimeType?: string; type?: string }>;
};

export type ServerProfile = Omit<ProfileViewModel, "id"> & {
  id?: string;
  userId?: string;
  avatar?: ServerRemoteMedia | null;
  cover?: ServerRemoteMedia | null;
};

export type ServerFeedItem = {
  id: string;
  type: string;
  anonymous?: boolean;
  title: string;
  summary: string;
  body: string;
  tags: string[];
  status?: string;
  visibility?: string;
  publicationState?: "draft" | "scheduled" | "published" | "stopped";
  commentPermission?: "everyone" | "contacts" | "off";
  contentDisclosure?: "original" | "repost" | "ai_assisted" | "ai_generated";
  sourceNote?: string;
  locationLabel?: string;
  coverMediaId?: string | null;
  featureData: Record<string, unknown> | null;
  createdAt: string;
  updatedAt?: string;
  author: ServerAuthor;
  circle: {
    id: string;
    slug: string;
    name: string;
    avatarUrl?: string | null;
    lifecycleStatus?: "active" | "archived";
  } | null;
  media: ServerRemoteMedia[];
  stats: { likes: number; saves: number; comments: number };
  viewer: { liked: boolean; saved: boolean; owner: boolean };
};

export type ServerFeedPage = {
  items: ServerFeedItem[];
  nextCursor: string | null;
  sessionId?: string | null;
};

export type ServerCirclePostPage = ServerFeedPage & {
  pinnedItems: ServerFeedItem[];
  pinnedPostIds: string[];
};

export type ServerComment = {
  id: string;
  anonymous?: boolean;
  postId?: string;
  parentId?: string | null;
  body: string;
  createdAt: string;
  author: ServerAuthor | null;
  likeCount?: number;
  likes?: number;
  liked?: boolean;
  viewerLiked?: boolean;
  stats?: { likes: number };
  viewer?: { owner: boolean; liked: boolean };
  replies?: ServerComment[];
  deleted?: boolean;
  pending?: boolean;
  media?: ServerRemoteMedia | null;
};
