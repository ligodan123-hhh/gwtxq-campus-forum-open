import { badgeBenefits } from "@/lib/badge-benefits";
import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { readBadgeDashboard } from "@/lib/server/badge-engine";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ badgeId: string }> },
) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const { badgeId } = await params;
    const dashboard = await readBadgeDashboard(viewer.user.id);
    const item = dashboard.items.find(
      (entry) => entry.definition.id === badgeId,
    );
    if (!item)
      throw new ApiError(404, "badge_not_found", "徽章不存在或已下线。");

    return {
      item: {
        ...item,
        benefits: badgeBenefits(item.definition),
      },
    };
  });
}
