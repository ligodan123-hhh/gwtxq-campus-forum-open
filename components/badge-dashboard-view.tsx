"use client";

import {
  BadgeHubView,
  type BadgeProfileSummary,
} from "@/components/badges/badge-hub-view";
import { BadgeDetailView } from "@/components/badges/badge-detail-view";
import {
  BadgePageShell,
  type BadgeShowcaseLayout,
} from "@/components/badges/badge-shared";
import type { CampusAccessStatus } from "@/lib/campus-capabilities";
import type { CircleCreationEligibility } from "@/lib/circle-governance";
import {
  resolveBadgeActionTarget,
  type BadgeActionCandidate,
  type BadgeActionTarget,
  type BadgeDashboardItemView,
} from "@/lib/badge-experience";
import type {
  EntitlementViewModel,
  GrowthSummaryViewModel,
  IdentityMarkViewModel,
} from "@/lib/identity-recognition";
import type { MissionProgressViewModel } from "@/lib/missions";
import type { MembershipViewModel } from "@/lib/membership";

export type { BadgeDashboardItemView } from "@/lib/badge-experience";

export type BadgeDashboardMode =
  | "hub"
  | "detail";

type BadgeDashboardViewProps = {
  owner: boolean;
  profileName: string;
  profile?: BadgeProfileSummary;
  backHref: string;
  items: BadgeDashboardItemView[];
  mode?: BadgeDashboardMode;
  badgeId?: string;
  identity?: {
    status: CampusAccessStatus;
    label?: string;
    mark?: IdentityMarkViewModel | null;
  };
  growth?: GrowthSummaryViewModel;
  entitlements?: EntitlementViewModel[];
  circleEligibility?: CircleCreationEligibility;
  missions?: MissionProgressViewModel[];
  membership?: MembershipViewModel;
  membershipVisible?: boolean;
  actionTarget?: BadgeActionTarget;
  actionCandidates?: BadgeActionCandidate[];
  viewerId?: string;
  busy?: boolean;
  onSaveShowcase?: (
    layout: BadgeShowcaseLayout,
  ) => void | Promise<void>;
};

export function BadgeDashboardView({
  owner,
  profileName,
  profile,
  backHref,
  items,
  mode = "hub",
  badgeId,
  identity,
  growth,
  entitlements,
  circleEligibility,
  missions,
  membership,
  membershipVisible = false,
  actionTarget,
  actionCandidates,
  viewerId = "viewer",
  busy = false,
  onSaveShowcase,
}: BadgeDashboardViewProps) {
  if (mode === "detail") {
    const item = items.find((entry) => entry.definition.id === badgeId);
    if (!item)
      return (
        <BadgePageShell
          title={owner ? "徽章不存在" : "徽章未公开"}
          description={
            owner
              ? "这枚徽章可能已下线"
              : `${profileName}没有公开这枚徽章`
          }
          backHref={backHref}
        >
          <div className="mt-6 rounded-[20px] bg-secondary/35 p-5 text-sm leading-6 text-muted-foreground">
            {owner
              ? "返回徽章中心查看当前可用的成长路线与功能凭证。"
              : "公开徽章册只展示对方已获得并允许公开的校园成长记录。"}
          </div>
        </BadgePageShell>
      );
    const action =
      actionTarget ??
      resolveBadgeActionTarget(item.definition, {
        viewerId,
        candidates: actionCandidates,
        from: owner
          ? `/me/badges/${item.definition.id}`
          : `/profile/${viewerId}/badges/${item.definition.id}`,
      });
    return (
      <BadgeDetailView
        item={item}
        action={action}
        owner={owner}
        profileName={profileName}
        backHref={backHref}
      />
    );
  }

  return (
    <BadgeHubView
      owner={owner}
      profileName={profileName}
      profile={profile}
      backHref={backHref}
      items={items}
      identity={identity}
      growth={growth}
      entitlements={entitlements}
      circleEligibility={circleEligibility}
      missions={missions}
      membership={membership}
      membershipVisible={membershipVisible}
      busy={busy}
      onSaveShowcase={onSaveShowcase}
    />
  );
}
