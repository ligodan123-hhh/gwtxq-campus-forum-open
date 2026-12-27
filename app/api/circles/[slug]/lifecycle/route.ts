import { eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { transitionCircleLifecycle } from "@/lib/server/circle-lifecycle";
import { getDatabase } from "@/lib/server/db/client";
import { circles } from "@/lib/server/db/schema";

const schema = z.object({
  action: z.literal("archive"),
  reason: z.string().trim().min(4).max(500),
  idempotencyKey: z.string().trim().min(8).max(160),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("circle.manage");
    const input = schema.parse(await request.json());
    const { slug } = await params;
    const [circle] = await getDatabase()
      .select({ id: circles.id, ownerId: circles.ownerId })
      .from(circles)
      .where(eq(circles.slug, slug))
      .limit(1);
    if (!circle) throw new ApiError(404, "circle_not_found", "圈子不存在。");
    if (circle.ownerId !== viewer.user.id)
      throw new ApiError(403, "circle_owner_required", "只有圈主可以删除自己的圈子。");

    const result = await transitionCircleLifecycle({
      circleId: circle.id,
      action: input.action,
      actor: { kind: "user", id: viewer.user.id },
      expectedOwnerId: viewer.user.id,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    });
    return {
      id: result.id,
      slug: result.slug,
      lifecycleStatus: result.lifecycleStatus,
      archivedAt: result.archivedAt?.toISOString() ?? null,
      changed: result.changed,
    };
  });
}
