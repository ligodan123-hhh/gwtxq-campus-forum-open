import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import {
  getTestAccountCleanupImpact,
  purgeExplicitUserAccounts,
} from "@/lib/server/test-account-cleanup";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("dry_run"),
    userIds: z.array(z.string().uuid()).min(1).max(10),
  }),
  z.object({
    action: z.literal("purge"),
    userIds: z.array(z.string().uuid()).min(1).max(10),
    confirmed: z.literal(true),
    mediaPolicy: z.enum(["keep", "delete"]).optional(),
    reason: z.string().trim().min(10).max(500),
    idempotencyKey: z.string().trim().min(8).max(120),
  }),
]);

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requirePlatformCapability("platform.admin");
    const input = schema.parse(await request.json());
    const userIds = [...new Set(input.userIds)];
    if (input.action === "dry_run") {
      return {
        action: "dry_run",
        impacts: await Promise.all(
          userIds.map((userId) => getTestAccountCleanupImpact(userId, userIds)),
        ),
        historicalBackupNotice: "历史加密备份不在本轮清理范围内，仍按既定保留周期管理。",
      };
    }
    return purgeExplicitUserAccounts({
      userIds,
      actorStaffId: actor.staffAccount.id,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      mediaPolicy: input.mediaPolicy,
    });
  });
}
