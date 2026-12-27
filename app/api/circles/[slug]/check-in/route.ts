import { and, eq } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireVerifiedAccount } from "@/lib/server/auth/session";
import { recordServerCircleContribution } from "@/lib/server/circle-governance";
import { getDatabase } from "@/lib/server/db/client";
import { circleMembers, circles } from "@/lib/server/db/schema";
import { campusDateKey } from "@/lib/campus-time";

export async function POST(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return withApi(async () => {
    const viewer = await requireVerifiedAccount();
    const { slug } = await params;
    const db = getDatabase();
    const [circle] = await db.select().from(circles).where(eq(circles.slug, slug)).limit(1);
    if (!circle || circle.official || circle.lifecycleStatus !== "active")
      throw new ApiError(404, "circle_not_found", "用户圈不存在或已关闭。");
    const [member] = await db.select({ role: circleMembers.role }).from(circleMembers).where(and(
      eq(circleMembers.circleId, circle.id),
      eq(circleMembers.userId, viewer.user.id),
    )).limit(1);
    if (!member && circle.ownerId !== viewer.user.id) throw new ApiError(403, "circle_membership_required", "加入圈子后才能签到。");
    const day = campusDateKey(new Date())!;
    const recorded = await recordServerCircleContribution({
      eventKey: `circle-check-in:${viewer.user.id}:${circle.id}:${day}`,
      circleId: circle.id,
      userId: viewer.user.id,
      type: "check_in",
    });
    return { recorded, day };
  });
}
