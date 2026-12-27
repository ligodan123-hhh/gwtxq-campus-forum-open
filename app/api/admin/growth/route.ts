import { eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import { profiles, users } from "@/lib/server/db/schema";
import {
  readGrowth,
  recordGrowthEvent,
  revokeGrowthEvent,
} from "@/lib/server/growth";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const mutationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("adjust"),
    userId: z.string().uuid(),
    points: z.number().int().min(1).max(100),
    reason: z.string().trim().min(4).max(500),
  }),
  z.object({
    action: z.literal("revoke_event"),
    eventId: z.string().uuid(),
    reason: z.string().trim().min(4).max(500),
  }),
]);

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("badge.read");
    const handle = new URL(request.url).searchParams.get("user")?.trim().toLowerCase();
    if (!handle) return { subject: null, summary: null, events: [] };
    const [subject] = await getDatabase()
      .select({ id: users.id, handle: users.handle, nickname: profiles.nickname })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .where(eq(users.handle, handle))
      .limit(1);
    if (!subject) throw new ApiError(404, "user_not_found", "没有找到该用户。" );
    return { subject, ...(await readGrowth(subject.id, true)) };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("growth.adjust");
    const input = mutationSchema.parse(await request.json());
    if (input.action === "adjust") {
      await recordGrowthEvent({
        userId: input.userId,
        eventKey: `growth:admin:${crypto.randomUUID()}`,
        type: "admin_adjustment",
        points: input.points,
        description: input.reason,
        sourceType: "admin_adjustment",
        sourceId: staff.staffAccount.id,
        metadata: { actorStaffId: staff.staffAccount.id },
      });
    } else {
      const revoked = await revokeGrowthEvent({
        eventId: input.eventId,
        reason: input.reason,
      });
      if (!revoked) throw new ApiError(409, "growth_event_not_active", "该成长事件不存在或已经失效。" );
    }
    return { ok: true };
  });
}
