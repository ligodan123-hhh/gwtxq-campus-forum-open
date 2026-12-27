import { z } from "zod";

import { PLATFORM_FEATURE_KEYS } from "@/lib/platform-features";
import { withApi } from "@/lib/server/api-response";
import {
  listPlatformFeatureFlags,
  setPlatformFeatureFlag,
} from "@/lib/server/feature-flags";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const updateSchema = z.object({
  key: z.enum(PLATFORM_FEATURE_KEYS),
  rolloutStatus: z.enum(["OFF", "BETA", "PUBLIC"]).optional(),
  enabled: z.boolean().optional(),
  reason: z.string().trim().min(8).max(300),
  idempotencyKey: z.string().uuid(),
}).refine(
  (value) => value.rolloutStatus !== undefined || value.enabled !== undefined,
  { message: "请选择功能状态。" },
);

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("feature.configure");
    return { items: await listPlatformFeatureFlags() };
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requirePlatformCapability("feature.configure");
    const input = updateSchema.parse(await request.json());
    const rolloutStatus =
      input.rolloutStatus ?? (input.enabled ? "PUBLIC" : "OFF");
    return {
      items: await setPlatformFeatureFlag({
        key: input.key,
        rolloutStatus,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        actorStaffId: viewer.staffAccount.id,
      }),
    };
  });
}
