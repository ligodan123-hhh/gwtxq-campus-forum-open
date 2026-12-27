import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { createReportWithCase } from "@/lib/server/moderation-service";

const reportSchema = z.object({
  targetType: z.enum([
    "post",
    "comment",
    "user",
    "message",
    "circle",
    "organization",
    "transaction",
  ]),
  targetId: z.string().min(1).max(120),
  reason: z.string().trim().min(1).max(80),
  detail: z.string().trim().max(500).default(""),
  idempotencyKey: z.string().min(8).max(120),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    await enforceRateLimit({
      key: `report:${viewer.user.id}`,
      limit: 20,
      windowMs: 60 * 60 * 1_000,
      message: "提交举报过于频繁，请稍后再试。",
    });
    const input = reportSchema.parse(await request.json());
    return createReportWithCase({
      reporterId: viewer.user.id,
      ...input,
    });
  });
}
