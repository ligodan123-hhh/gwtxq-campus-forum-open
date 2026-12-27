import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { recordAdEvent } from "@/lib/server/advertising";
import { requireViewer } from "@/lib/server/auth/session";

const eventSchema = z.object({
  placementId: z.string().uuid(),
  creativeId: z.string().uuid(),
  eventType: z.enum(["impression", "click", "hide", "report"]),
  eventKey: z.string().trim().min(12).max(160),
  visibleRatio: z.number().min(0).max(1).optional(),
  visibleMs: z.number().int().min(0).max(60_000).optional(),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const result = await recordAdEvent({
      ...eventSchema.parse(await request.json()),
      viewerId: viewer.user.id,
    });
    return { recorded: true, ...result };
  });
}
