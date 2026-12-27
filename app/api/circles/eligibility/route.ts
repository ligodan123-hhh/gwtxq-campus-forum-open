import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getServerCircleCreationEligibility } from "@/lib/server/circle-governance";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import { CIRCLE_CREATION_RULES } from "@/lib/circle-governance";

/**
 * 建圈资格查询：Web 发布器与 App 建圈页在填写前先拿这个，
 * 避免用户填完整张表单才收到 403「还需获得…徽章」。
 */
export async function GET() {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const featureEnabled = await isPlatformFeatureEnabled("circleCreation");
    const eligibility = await getServerCircleCreationEligibility(viewer.user.id);
    return {
      canCreate: featureEnabled && eligibility.canCreate,
      featureEnabled,
      reason: featureEnabled
        ? eligibility.reason
        : "圈子创建当前已暂停，已有圈子和历史申请不受影响。",
      ownedCount: eligibility.activeOwnedCount,
      maxOwned: eligibility.totalQuota ?? CIRCLE_CREATION_RULES.maxOwned,
      requiredBadges: eligibility.badgeRequirements,
      remainingSlots: eligibility.remainingSlots ?? 0,
    };
  });
}