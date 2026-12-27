"use client";

import { useEffect, useMemo } from "react";

import {
  BadgeDashboardView,
  type BadgeDashboardMode,
  type BadgeDashboardItemView,
} from "@/components/badge-dashboard-view";
import { getProfileHref } from "@/components/profile-avatar-link";
import { useMockStore } from "@/hooks/use-mock-store";
import { getBadgeProgress, nextBadgeTier } from "@/lib/badges";
import { getAllUsers } from "@/lib/mock-data";
import { getCircleCreationEligibility } from "@/lib/circle-governance";
import { getAllFeedItems } from "@/lib/mock-store";
import {
  identityMarkFromVerificationRecords,
  type EntitlementViewModel,
} from "@/lib/identity-recognition";
import { readMockGrowth } from "@/lib/mock-growth";
import { membershipView } from "@/lib/membership";

export function BadgeWallClient({
  userId,
  profileName,
  owner,
  mode = "hub",
  badgeId,
}: {
  userId: string;
  profileName: string;
  owner: boolean;
  mode?: BadgeDashboardMode;
  badgeId?: string;
}) {
  const {
    state,
    evaluateCurrentUserBadges,
    setBadgeShowcaseLayout,
  } = useMockStore();
  const currentUser = getAllUsers().find((user) => user.id === userId);
  const mockIdentityMark = identityMarkFromVerificationRecords(
    userId,
    currentUser?.identityVerifications,
    currentUser?.campusAccessStatus,
  );

  useEffect(() => {
    if (owner) evaluateCurrentUserBadges();
  }, [evaluateCurrentUserBadges, owner]);

  const items = useMemo<BadgeDashboardItemView[]>(() => {
    const progress = getBadgeProgress(state, userId);
    const records = state.userBadges.filter(
      (badge) => badge.userId === userId,
    );

    return progress.map((item) => {
      const record = records.find(
        (badge) => badge.badgeId === item.definition.id,
      );
      const lifecycle =
        record?.status === "revoked"
          ? ("revoked" as const)
          : record?.status === "active" || item.earned
            ? ("active" as const)
            : item.current > 0
              ? ("progress" as const)
              : ("locked" as const);
      return {
        definition: item.definition,
        progress: item.current,
        level: item.level,
        earned: lifecycle === "active",
        visible: record?.visible ?? true,
        nextTier: nextBadgeTier(item.definition, item.level),
        percent: item.percent,
        slot: record?.showcaseSlot ?? null,
        unlockedAt: record?.awardedAt
          ? [{ level: Math.max(1, item.level), at: record.awardedAt }]
          : [],
        lifecycle,
      };
    }).filter((item) =>
      owner ||
      (item.earned &&
        item.visible &&
        item.definition.showcasePolicy === "public_optional" &&
        item.definition.kind !== "certification" &&
        item.definition.kind !== "role"),
    ).map((item) =>
      owner
        ? item
        : {
            ...item,
            progress:
              item.definition.tiers.find((tier) => tier.level === item.level)
                ?.threshold ?? 1,
            nextTier: null,
            percent: 100,
          },
    );
  }, [owner, state, userId]);
  const actionCandidates = useMemo(
    () =>
      getAllFeedItems(state, state.profile.id).map((item) => ({
        id: item.detailId,
        authorId: item.authorId,
        title: item.title,
        href: `${item.detailHref}?focus=comments&from=${encodeURIComponent(
          badgeId ? `/me/badges/${badgeId}` : "/me/badges",
        )}#comments`,
        badgeActionKey: item.badgeActionKey,
        approved: item.auditStatus === "approved",
        deleted: state.deletedPostIds.includes(item.detailId),
        anonymous: item.anonymous,
        commentCount: item.stats.comments,
      })),
    [badgeId, state],
  );
  const growth = useMemo(() => readMockGrowth(state, userId).summary, [state, userId]);
  const entitlements = useMemo<EntitlementViewModel[]>(
    () =>
      state.capabilityEntitlements
        .filter((item) => item.userId === userId)
        .map((item) => ({
          id: item.id,
          key: item.key,
          quantity: item.quantity,
          status: item.status,
          source: item.source,
          reason: "当前展示权益",
          startsAt: item.createdAt,
          expiresAt: item.expiresAt ?? null,
        })),
    [state.capabilityEntitlements, userId],
  );

  return (
    <BadgeDashboardView
      owner={owner}
      profileName={profileName}
      profile={
        owner
          ? {
              nickname: state.profile.nickname,
              initials: state.profile.initials,
              avatarMediaId: state.profile.avatarMediaId,
            }
          : currentUser
            ? {
                nickname: currentUser.profile.nickname,
                initials: currentUser.profile.initials,
                avatarMediaId: currentUser.profile.avatarMediaId,
              }
            : undefined
      }
      backHref={
        owner
          ? mode === "hub"
            ? "/me"
            : "/me/badges"
          : mode === "detail"
            ? `/profile/${userId}/badges`
            : getProfileHref(userId)
      }
      items={items}
      mode={mode}
      badgeId={badgeId}
      viewerId={state.profile.id}
      actionCandidates={actionCandidates}
      identity={
        owner
          ? {
              status: currentUser?.campusAccessStatus ?? "unverified",
              mark: mockIdentityMark,
            }
          : undefined
      }
      growth={owner ? growth : undefined}
      entitlements={owner ? entitlements : undefined}
      circleEligibility={owner ? getCircleCreationEligibility(state, userId) : undefined}
      membership={owner ? membershipView("free") : undefined}
      onSaveShowcase={owner ? setBadgeShowcaseLayout : undefined}
    />
  );
}
