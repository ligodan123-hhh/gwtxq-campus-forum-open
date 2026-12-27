import { inArray } from "drizzle-orm";
import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { evaluateBadgesForUser } from "@/lib/server/badge-engine";
import { getDatabase } from "@/lib/server/db/client";
import { platformAuditLogs, sessions, users } from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const schema = z.object({
  userIds: z.array(z.string().uuid()).min(1).max(25),
  action: z.enum(["revoke_sessions", "growth_recalibrate"]),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requirePlatformCapability("platform.admin");
    const input = schema.parse(await request.json());
    const userIds = [...new Set(input.userIds)];
    const db = getDatabase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, userIds));
    const existingIds = existing.map((item) => item.id);
    if (input.action === "revoke_sessions") {
      await db.transaction(async (tx) => {
        await tx.delete(sessions).where(inArray(sessions.userId, existingIds));
        await tx.insert(platformAuditLogs).values(
          existingIds.map((userId) => ({
            actorStaffId: actor.staffAccount.id,
            capability: "platform.admin",
            action: "user_bulk.revoke_sessions",
            targetType: "user",
            targetId: userId,
            idempotencyKey: `${input.idempotencyKey}:${userId}`,
            reason: input.reason,
            metadata: { batchSize: existingIds.length },
          })),
        ).onConflictDoNothing();
      });
    } else {
      for (const userId of existingIds) {
        await evaluateBadgesForUser(userId, { allowDowngrade: true });
      }
      if (existingIds.length) {
        await db.insert(platformAuditLogs).values(
          existingIds.map((userId) => ({
            actorStaffId: actor.staffAccount.id,
            capability: "growth.adjust",
            action: "user_bulk.growth_recalibrate",
            targetType: "user",
            targetId: userId,
            idempotencyKey: `${input.idempotencyKey}:${userId}`,
            reason: input.reason,
            metadata: { batchSize: existingIds.length },
          })),
        ).onConflictDoNothing();
      }
    }
    return {
      selectedCount: userIds.length,
      processedCount: existingIds.length,
      skippedCount: userIds.length - existingIds.length,
      action: input.action,
    };
  });
}
