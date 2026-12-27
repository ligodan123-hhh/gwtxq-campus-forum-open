import { eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import { users } from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";
import { createStaffPrivacyGrant } from "@/lib/server/staff-privacy-access";

const schema = z.object({
  targetUserId: z.string().uuid(),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().min(8).max(120),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("platform.admin");
    if (!staff.mfaVerifiedAt) {
      throw new ApiError(
        403,
        "staff_mfa_required",
        "请先完成后台强登录与 MFA 验证。",
      );
    }
    const input = schema.parse(await request.json());
    await enforceRateLimit({
      key: `staff-privacy:${staff.staffAccount.id}:${requestIp(request)}`,
      limit: 6,
      windowMs: 15 * 60 * 1_000,
      message: "隐私访问申请过于频繁，请稍后再试。",
    });

    const db = getDatabase();
    const [target] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, input.targetUserId))
      .limit(1);
    if (!target) throw new ApiError(404, "user_not_found", "用户不存在。");

    const grant = await createStaffPrivacyGrant({
      staffAccountId: staff.staffAccount.id,
      targetUserId: target.id,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      authenticatedAt: staff.mfaVerifiedAt,
    });
    return {
      grantId: grant.id,
      targetUserId: grant.targetUserId,
      expiresAt: grant.expiresAt.toISOString(),
    };
  });
}
