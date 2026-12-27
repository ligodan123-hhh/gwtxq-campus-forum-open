import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  platformAuditLogs,
  sessions,
  users,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const schema = z.object({
  action: z.enum(["force_logout", "force_password_reset"]),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().min(8).max(120),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("platform.admin");
    const { id: userId } = await params;
    const input = schema.parse(await request.json());
    const db = getDatabase();
    return db.transaction(async (tx) => {
      const [replay] = await tx
        .select({ id: platformAuditLogs.id })
        .from(platformAuditLogs)
        .where(
          and(
            eq(platformAuditLogs.actorStaffId, staff.staffAccount.id),
            eq(platformAuditLogs.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (replay) return { ok: true, replayed: true };
      const [target] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!target) throw new ApiError(404, "user_not_found", "用户不存在。");

      if (input.action === "force_password_reset") {
        await tx
          .update(users)
          .set({ requiresPasswordReset: true, updatedAt: new Date() })
          .where(eq(users.id, target.id));
      }
      await tx.delete(sessions).where(eq(sessions.userId, target.id));
      await tx.insert(platformAuditLogs).values({
        actorStaffId: staff.staffAccount.id,
        capability: "platform.admin",
        action: `user_security.${input.action}`,
        targetType: "user",
        targetId: target.id,
        idempotencyKey: input.idempotencyKey,
        reason: input.reason,
        metadata: {},
      });
      return { ok: true, replayed: false };
    });
  });
}
