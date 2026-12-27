import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import { profiles, users } from "@/lib/server/db/schema";
import {
  grantEntitlement,
  readEntitlements,
  revokeEntitlement,
} from "@/lib/server/entitlements";
import { eq } from "drizzle-orm";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("grant"),
    userId: z.string().uuid(),
    key: z.enum(["profile.theme_pack", "chat.theme_pack"]),
    quantity: z.number().int().min(1).max(20).default(1),
    reason: z.string().trim().min(4).max(500),
    expiresAt: z.string().datetime().nullable().optional(),
  }),
  z.object({
    action: z.literal("revoke"),
    entitlementId: z.string().uuid(),
    reason: z.string().trim().min(4).max(500),
  }),
]);

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("entitlement.read");
    const handle = new URL(request.url).searchParams.get("user")?.trim().toLowerCase();
    if (!handle) return { subject: null, entitlements: [] };
    const [subject] = await getDatabase()
      .select({ id: users.id, handle: users.handle, nickname: profiles.nickname })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .where(eq(users.handle, handle))
      .limit(1);
    if (!subject) throw new ApiError(404, "user_not_found", "没有找到该用户。");
    return { subject, entitlements: await readEntitlements(subject.id, true) };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const input = schema.parse(await request.json());
    const staff = await requirePlatformCapability(
      input.action === "grant" ? "entitlement.grant" : "entitlement.revoke",
    );
    if (input.action === "grant")
      return grantEntitlement({
        userId: input.userId,
        key: input.key,
        quantity: input.quantity,
        reason: input.reason,
        actorStaffId: staff.staffAccount.id,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      });
    return revokeEntitlement({
      entitlementId: input.entitlementId,
      actorStaffId: staff.staffAccount.id,
      reason: input.reason,
    });
  });
}
