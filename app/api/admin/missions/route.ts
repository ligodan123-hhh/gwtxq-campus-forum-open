import { eq } from "drizzle-orm";
import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  missionDefinitions,
  platformAuditLogs,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { syncMissionDefinitions } from "@/lib/server/missions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// W10 (additive): operations view + lightweight toggle/goal edit for the
// mission (daily / growth task) definitions backing /api/me/missions.
// Definitions are seeded from code via syncMissionDefinitions; operations may
// only flip active and retune the numeric goal. Every write is audited.

const updateSchema = z
  .object({
    code: z.string().trim().min(1).max(80),
    active: z.boolean().optional(),
    target: z.number().int().min(1).max(10_000).optional(),
    reason: z.string().trim().min(8).max(500),
    idempotencyKey: z.string().uuid(),
  })
  .refine((value) => value.active !== undefined || value.target !== undefined, {
    message: "请至少修改启用状态或目标值。",
  });

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("product.manage");
    await syncMissionDefinitions();
    const db = getDatabase();
    const items = await db
      .select()
      .from(missionDefinitions)
      .orderBy(missionDefinitions.cadence, missionDefinitions.code);
    return {
      items: items.map((item) => ({
        code: item.code,
        title: item.title,
        description: item.description,
        cadence: item.cadence,
        metricType: item.metricType,
        target: item.target,
        rewardKey: item.rewardKey,
        active: item.active,
        updatedAt: item.updatedAt?.toISOString() ?? null,
      })),
    };
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("product.manage");
    const input = updateSchema.parse(await request.json());
    const db = getDatabase();
    const patch: { active?: boolean; target?: number } = {};
    if (input.active !== undefined) patch.active = input.active;
    if (input.target !== undefined) patch.target = input.target;
    await db
      .update(missionDefinitions)
      .set(patch)
      .where(eq(missionDefinitions.code, input.code));
    await db.insert(platformAuditLogs).values({
      actorStaffId: staff.staffAccount.id,
      capability: "product.manage",
      action: "mission.update",
      targetType: "mission",
      targetId: input.code,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      metadata: {
        active: input.active ?? null,
        target: input.target ?? null,
      },
    });
    await syncMissionDefinitions();
    const [item] = await db
      .select()
      .from(missionDefinitions)
      .where(eq(missionDefinitions.code, input.code))
      .limit(1);
    return {
      item: item
        ? {
            code: item.code,
            title: item.title,
            description: item.description,
            cadence: item.cadence,
            metricType: item.metricType,
            target: item.target,
            rewardKey: item.rewardKey,
            active: item.active,
            updatedAt: item.updatedAt?.toISOString() ?? null,
          }
        : null,
    };
  });
}
