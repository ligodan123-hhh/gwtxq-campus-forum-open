import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { resolveActivityPhase, reviewActivity } from "@/lib/server/activities";
import { getDatabase } from "@/lib/server/db/client";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const reviewSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(200).optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const staff = await requirePlatformCapability("content.review");
    const payload = reviewSchema.parse(await request.json());
    const updated = await reviewActivity(getDatabase(), {
      activityId: id,
      staffId: staff.staffAccount.id,
      decision: payload.decision,
      reason: payload.reason,
    });
    return {
      activity: { ...updated, phase: resolveActivityPhase(updated, new Date()) },
    };
  });
}