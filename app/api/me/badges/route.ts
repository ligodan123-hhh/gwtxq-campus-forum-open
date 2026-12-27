import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { badgeBenefits } from "@/lib/badge-benefits";
import { campusStatusLabel, getCampusCapabilities } from "@/lib/campus-capabilities";
import {
  evaluateBadgesForUser,
  readBadgeDashboard,
} from "@/lib/server/badge-engine";
import { getServerCircleCreationEligibility } from "@/lib/server/circle-governance";
import { readEntitlements } from "@/lib/server/entitlements";
import { readGrowth } from "@/lib/server/growth";
import { readIdentityOverview } from "@/lib/server/identity";
import { getMembershipForUser } from "@/lib/server/membership";
import { syncUserMissions } from "@/lib/server/missions";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    // Keep the visible badge row and circle eligibility on the same current
    // contribution facts, including after a revoke or a rules correction.
    await evaluateBadgesForUser(viewer.user.id, { allowDowngrade: true });
    const [
      dashboard,
      identity,
      growth,
      entitlements,
      circleEligibility,
      missions,
      membership,
    ] =
      await Promise.all([
        readBadgeDashboard(viewer.user.id),
        readIdentityOverview(viewer.user.id),
        readGrowth(viewer.user.id),
        readEntitlements(viewer.user.id, true),
        getServerCircleCreationEligibility(viewer.user.id),
        syncUserMissions(viewer.user.id),
        getMembershipForUser(viewer.user.id),
      ]);
    return {
      ...dashboard,
      items: dashboard.items.map((item) => ({ ...item, benefits: badgeBenefits(item.definition) })),
      verification: {
        status: viewer.user.campusAccessStatus,
        label: campusStatusLabel(viewer.user.campusAccessStatus),
        capabilities: getCampusCapabilities(viewer.user),
      },
      identity,
      growth: growth.summary,
      entitlements,
      circleEligibility,
      missions,
      membership,
    };
  });
}

export async function POST() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const capabilities = getCampusCapabilities(viewer.user);
    const newlyUnlocked = capabilities.canGrowBadges ? await evaluateBadgesForUser(viewer.user.id) : [];
    return { newlyUnlocked, ...(await readBadgeDashboard(viewer.user.id)) };
  });
}
