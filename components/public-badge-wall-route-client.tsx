"use client";

import { useSearchParams } from "next/navigation";

import { BadgeWallClient } from "@/components/badge-wall-client";
import { useMockStore } from "@/hooks/use-mock-store";
import { getCurrentUserId } from "@/lib/mock-data";
import { getProfileById } from "@/lib/mock-store";

export function PublicBadgeWallRouteClient({
  userId: explicitUserId,
  badgeId,
}: {
  userId?: string;
  badgeId?: string;
} = {}) {
  const params = useSearchParams();
  const { state } = useMockStore();
  const userId = explicitUserId ?? params.get("userId") ?? getCurrentUserId();
  const profile = getProfileById(state, userId);
  return (
    <BadgeWallClient
      userId={userId}
      profileName={profile?.nickname ?? "同学"}
      owner={userId === state.profile.id}
      mode={badgeId ? "detail" : "hub"}
      badgeId={badgeId}
    />
  );
}
