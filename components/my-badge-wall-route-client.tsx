"use client";

import { BadgeWallClient } from "@/components/badge-wall-client";
import type { BadgeDashboardMode } from "@/components/badge-dashboard-view";
import { useMockStore } from "@/hooks/use-mock-store";

export function MyBadgeWallRouteClient({
  mode = "hub",
  badgeId,
}: {
  mode?: BadgeDashboardMode;
  badgeId?: string;
} = {}) {
  const { state } = useMockStore();
  return (
    <BadgeWallClient
      userId={state.profile.id}
      profileName={state.profile.nickname}
      owner
      mode={mode}
      badgeId={badgeId}
    />
  );
}
