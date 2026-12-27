import type { FeedLayout } from "@/components/feed-card";
import type {
  CampusAccessStatus,
  CampusCapabilities,
} from "@/lib/campus-capabilities";
import type { UnreadSummary } from "@/lib/message-center";
import type { ThemeKey } from "@/lib/themes";
import type {
  PlatformFeatureKey,
  PlatformFeatureRolloutStatus,
} from "@/lib/platform-features";
import type { AnnouncementViewModel } from "@/lib/announcements";

export type CurrentPolicyResponse = {
  policy: {
    id: string;
    version: number;
    title: string;
    summary: string;
    requiresAcknowledgement: boolean;
    publishedAt: string | null;
  } | null;
  acknowledged: boolean;
  policies: Array<{
    policyKey: "terms" | "privacy" | "community_guidelines";
    id: string;
    version: number;
    title: string;
    summary: string;
    requiresAcknowledgement: boolean;
    acknowledged: boolean;
    publishedAt: string | null;
  }>;
};

export type ImportantPresentation = {
  item: {
    id: string;
    title: string;
    body: string;
    createdAt: string;
    target: { href: string; label: string } | null;
  } | null;
};

export const emptyUnreadSummary: UnreadSummary = {
  total: 0,
  chat: 0,
  notifications: 0,
  dm: 0,
  group: 0,
  notificationByCategory: {
    interactions: 0,
    announcements: 0,
    system: 0,
  },
};

export type AppBootstrapViewModel = {
  authenticated: boolean;
  viewer: {
    id: string;
    email: string;
    handle: string;
    nickname: string;
    initials: string;
    avatarMediaId: string | null;
    avatarUrl: string | null;
    emailVerified: boolean;
    campusEmailVerified: boolean;
    campusAccessStatus: CampusAccessStatus;
  } | null;
  capabilities: CampusCapabilities | null;
  features: Record<PlatformFeatureKey, PlatformFeatureRolloutStatus>;
  preferences: {
    feedLayout: FeedLayout;
    theme: ThemeKey;
    privacy: Record<string, boolean | string | Record<string, string>>;
    mutedSources: string[];
    mutedTypes: string[];
  };
  unread: UnreadSummary;
  announcements: { items: AnnouncementViewModel[] };
  policies: CurrentPolicyResponse;
  importantPresentation: ImportantPresentation;
};
