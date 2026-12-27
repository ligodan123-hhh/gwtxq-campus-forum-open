import { asc } from "drizzle-orm";
import { z } from "zod";

import {
  CAPABILITY_KEYS,
  type CapabilityKey,
} from "@/lib/campus-capabilities";
import { withApi } from "@/lib/server/api-response";
import { DEFAULT_CAPABILITY_POLICIES } from "@/lib/server/capability-policy";
import { getDatabase } from "@/lib/server/db/client";
import { capabilityPolicies } from "@/lib/server/db/schema";
import {
  recordPlatformAudit,
  requirePlatformCapability,
} from "@/lib/server/management-authorization";

const schema = z.object({
  key: z.enum(CAPABILITY_KEYS),
  enabled: z.boolean(),
  minimumTrust: z.enum(["account", "campus_verified"]),
  reason: z.string().trim().min(4).max(500).default("更新内容能力策略"),
});

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("feature.configure");
    const stored = await getDatabase()
      .select()
      .from(capabilityPolicies)
      .orderBy(asc(capabilityPolicies.key));
    return CAPABILITY_KEYS.map((key) => {
      const override = stored.find((item) => item.key === key);
      return override ?? DEFAULT_CAPABILITY_POLICIES[key as CapabilityKey];
    });
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("feature.configure");
    const input = schema.parse(await request.json());
    const [policy] = await getDatabase()
      .insert(capabilityPolicies)
      .values({
        key: input.key,
        enabled: input.enabled,
        minimumTrust: input.minimumTrust,
        updatedBy: null,
        updatedByStaffId: staff.staffAccount.id,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: capabilityPolicies.key,
        set: {
          enabled: input.enabled,
          minimumTrust: input.minimumTrust,
          updatedBy: null,
          updatedByStaffId: staff.staffAccount.id,
          updatedAt: new Date(),
        },
      })
      .returning();
    await recordPlatformAudit({
      actorId: staff.staffAccount.id,
      capability: "feature.configure",
      action: "capability_policy.updated",
      targetType: "capability_policy",
      targetId: input.key,
      reason: input.reason,
      metadata: {
        enabled: input.enabled,
        minimumTrust: input.minimumTrust,
      },
    });
    return policy;
  });
}
