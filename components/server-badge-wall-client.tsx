"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  BadgeDashboardView,
  type BadgeDashboardMode,
  type BadgeDashboardItemView,
} from "@/components/badge-dashboard-view";
import type { BadgeShowcaseLayout } from "@/components/badges/badge-shared";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { apiRequest } from "@/lib/api-client";
import type { BadgeDefinition } from "@/lib/badges";
import type { CampusAccessStatus } from "@/lib/campus-capabilities";
import type { CircleCreationEligibility } from "@/lib/circle-governance";
import type { BadgeActionTarget } from "@/lib/badge-experience";
import type {
  BadgeLifecycleState,
  EntitlementViewModel,
  GrowthSummaryViewModel,
  IdentityMarkViewModel,
} from "@/lib/identity-recognition";
import type { MissionProgressViewModel } from "@/lib/missions";
import type { MembershipViewModel } from "@/lib/membership";
import { PageSkeleton } from "@/components/page-skeleton";
import { isFeaturePublic } from "@/lib/platform-features";

type Progress = {
  definition: BadgeDefinition;
  progress: number;
  pendingProgress?: number;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  earned: boolean;
  visible: boolean;
  nextTier: BadgeDefinition["tiers"][number] | null;
  percent: number;
  slot: number | null;
  unlockedAt: Array<{ level: number; at: string }>;
  lifecycle?: BadgeLifecycleState;
  expiresAt?: string | null;
  revokedReason?: string;
};

type Dashboard = {
  items: Progress[];
  showcase: Array<{ slot: number; badgeId: string }>;
  verification: {
    status: CampusAccessStatus;
    label: string;
    capabilities: { isCampusMember: boolean };
  };
  identity?: { primary: IdentityMarkViewModel | null };
  growth?: GrowthSummaryViewModel;
  entitlements?: EntitlementViewModel[];
  circleEligibility: CircleCreationEligibility;
  missions?: MissionProgressViewModel[];
  membership?: MembershipViewModel;
};

type BadgeDetail = {
  item: Progress;
};

function normalizeItems(items: Progress[]): BadgeDashboardItemView[] {
  return items.map((item) => ({
    ...item,
    slot:
      item.slot === 1 || item.slot === 2 || item.slot === 3
        ? item.slot
        : null,
  }));
}

export function ServerBadgeWallClient({
  mode = "hub",
  badgeId,
}: {
  mode?: BadgeDashboardMode;
  badgeId?: string;
} = {}) {
  const queryClient = useQueryClient();
  const bootstrap = useAppBootstrap();
  const query = useQuery({
    queryKey: ["me", "badges"],
    queryFn: () => apiRequest<Dashboard>("/api/me/badges"),
    enabled: mode !== "detail",
  });
  const detailQuery = useQuery({
    queryKey: ["me", "badges", badgeId],
    queryFn: () =>
      apiRequest<BadgeDetail>(`/api/me/badges/${badgeId}`),
    enabled: mode === "detail" && Boolean(badgeId),
  });
  const actionQuery = useQuery({
    queryKey: ["me", "badges", badgeId, "action"],
    queryFn: () =>
      apiRequest<{ action: BadgeActionTarget }>(
        `/api/me/badges/${badgeId}/action`,
      ),
    enabled: mode === "detail" && Boolean(badgeId),
  });
  const update = useMutation({
    mutationFn: (payload: { slots: BadgeShowcaseLayout }) =>
      apiRequest("/api/me/badges/showcase", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["me", "badges"] });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
  });

  if (mode === "detail" ? detailQuery.isLoading : query.isLoading)
    return <PageSkeleton variant="profile" label="身份与成就正在加载" />;

  return (
    <BadgeDashboardView
      owner
      profileName="我的"
      profile={
        bootstrap.data?.viewer
          ? {
              nickname: bootstrap.data.viewer.nickname,
              initials: bootstrap.data.viewer.initials,
              avatarUrl: bootstrap.data.viewer.avatarUrl,
              avatarMediaId: bootstrap.data.viewer.avatarMediaId,
            }
          : undefined
      }
      backHref={mode === "hub" ? "/me" : "/me/badges"}
      items={normalizeItems(
        mode === "detail"
          ? detailQuery.data?.item
            ? [detailQuery.data.item]
            : []
          : (query.data?.items ?? []),
      )}
      mode={mode}
      badgeId={badgeId}
      viewerId="me"
      actionTarget={actionQuery.data?.action}
      identity={
        query.data?.verification
          ? {
              status: query.data.verification.status,
              mark: query.data.identity?.primary ?? null,
            }
          : undefined
      }
      growth={query.data?.growth}
      entitlements={query.data?.entitlements}
      circleEligibility={query.data?.circleEligibility}
      missions={query.data?.missions}
      membership={query.data?.membership}
      membershipVisible={isFeaturePublic(
        bootstrap.data?.features,
        "personalPremium",
      )}
      busy={update.isPending}
      onSaveShowcase={async (slots) => {
        await update.mutateAsync({ slots });
      }}
    />
  );
}

type PublicBadge = {
  definition: BadgeDefinition;
  level: 1 | 2 | 3 | 4 | 5;
  primary: boolean;
  slot: number | null;
  awardedAt: string | null;
};

export function ServerPublicBadgeWallClient({
  userId,
  badgeId,
}: {
  userId: string;
  badgeId?: string;
}) {
  const query = useQuery({
    queryKey: ["profile", userId, "badges"],
    queryFn: () =>
      apiRequest<{
        profile: { userId: string; nickname: string };
        items: PublicBadge[];
      }>(`/api/profiles/${userId}/badges`),
  });

  if (query.isLoading)
    return <PageSkeleton variant="profile" label="公开徽章册正在加载" />;

  const items: BadgeDashboardItemView[] = (query.data?.items ?? []).map((item) => ({
      definition: item.definition,
      progress:
        item.definition.tiers.find((tier) => tier.level === item.level)
          ?.threshold ?? 1,
      level: item.level,
      earned: true,
      visible: true,
      nextTier: null,
      percent: 100,
      slot:
        item.slot === 1 || item.slot === 2 || item.slot === 3
          ? item.slot
          : null,
      unlockedAt: item.awardedAt
        ? [{ level: item.level, at: item.awardedAt }]
        : [],
    }));

  return (
    <BadgeDashboardView
      owner={false}
      profileName={query.data?.profile.nickname ?? "同学"}
      backHref={
        badgeId ? `/profile/${userId}/badges` : `/profile/${userId}`
      }
      items={items}
      mode={badgeId ? "detail" : "hub"}
      badgeId={badgeId}
      viewerId={userId}
    />
  );
}
