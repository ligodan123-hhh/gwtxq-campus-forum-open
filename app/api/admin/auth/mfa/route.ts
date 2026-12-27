import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  clearSession,
  clearStaffSession,
  createStaffSession,
} from "@/lib/server/auth/session";
import {
  completeMfaEnrollment,
  prepareMfaEnrollment,
  verifyStaffMfaChallenge,
} from "@/lib/server/auth/staff-mfa";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";

const verifySchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().trim().min(6).max(32),
  returnTo: z.string().max(300).optional(),
});

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withApi(async () => {
    const challengeId = new URL(request.url).searchParams.get("challenge");
    if (!challengeId) {
      throw new ApiError(400, "mfa_challenge_required", "缺少 MFA 验证请求。");
    }
    return prepareMfaEnrollment(challengeId);
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const input = verifySchema.parse(await request.json());
    await enforceRateLimit({
      key: `staff-mfa:${requestIp(request)}:${input.challengeId}`,
      limit: 10,
      windowMs: 10 * 60 * 1_000,
      message: "MFA 验证尝试过于频繁，请重新登录。",
    });
    const verified = await verifyStaffMfaChallenge({
      challengeId: input.challengeId,
      code: input.code,
      allowRecovery: true,
    });
    const recoveryCodes =
      verified.purpose === "enrollment"
        ? await completeMfaEnrollment(verified.staffAccountId)
        : null;
    await clearSession();
    await clearStaffSession();
    await createStaffSession(verified.staffAccountId, {
      mfaVerifiedAt: new Date(),
    });
    return {
      ok: true,
      recoveryCodes,
      redirectTo: recoveryCodes
        ? null
        : input.returnTo?.startsWith("/admin")
          ? input.returnTo
          : "/admin",
    };
  });
}
