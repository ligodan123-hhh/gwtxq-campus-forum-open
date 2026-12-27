import { eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { verifyPassword } from "@/lib/server/auth/password";
import {
  clearSession,
  clearStaffSession,
  createStaffSession,
} from "@/lib/server/auth/session";
import {
  createStaffMfaChallenge,
  getStaffMfaState,
} from "@/lib/server/auth/staff-mfa";
import { getDatabase } from "@/lib/server/db/client";
import { staffAccounts } from "@/lib/server/db/schema";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";
import { consumeStaffCaptcha } from "@/lib/server/staff-captcha";
import { testCodesEnabled } from "@/lib/server/test-mode";

const schema = z.object({
  identifier: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(256),
  challengeId: z.string().uuid(),
  captcha: z.string().trim().length(5),
});

const MAX_FAILED_LOGINS = 5;
const ACCOUNT_LOCK_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  return withApi(async () => {
    const input = schema.parse(await request.json());
    const localAcceptance =
      ["local", "local-test"].includes(process.env.APP_ENV ?? "") ||
      testCodesEnabled();
    await Promise.all([
      enforceRateLimit({
        key: `staff-login:ip:${requestIp(request)}`,
        limit: localAcceptance ? 100 : 15,
        windowMs: 15 * 60 * 1000,
        message: "后台登录尝试过于频繁，请稍后再试。",
      }),
      enforceRateLimit({
        key: `staff-login:account:${input.identifier}`,
        limit: localAcceptance ? 30 : 8,
        windowMs: 15 * 60 * 1000,
        message: "后台登录尝试过于频繁，请稍后再试。",
      }),
    ]);
    await consumeStaffCaptcha({
      challengeId: input.challengeId,
      answer: input.captcha,
      purpose: "login",
    });

    const db = getDatabase();
    const [account] = await db
      .select()
      .from(staffAccounts)
      .where(eq(staffAccounts.email, input.identifier))
      .limit(1);
    const now = new Date();
    if (account?.lockedUntil && account.lockedUntil > now) {
      throw new ApiError(
        423,
        "staff_account_locked",
        "后台账号已临时锁定，请稍后再试或联系创始人。",
      );
    }

    const passwordValid = account
      ? await verifyPassword(input.password, account.passwordHash)
      : false;
    if (!account || !passwordValid) {
      if (account) {
        const failedLoginCount = account.failedLoginCount + 1;
        await db
          .update(staffAccounts)
          .set({
            failedLoginCount,
            lockedUntil:
              failedLoginCount >= MAX_FAILED_LOGINS
                ? new Date(Date.now() + ACCOUNT_LOCK_MS)
                : null,
            updatedAt: now,
          })
          .where(eq(staffAccounts.id, account.id));
      }
      throw new ApiError(
        401,
        "invalid_staff_credentials",
        "后台账号或密码不正确，请使用新验证码重试。",
      );
    }
    if (account.status !== "active") {
      throw new ApiError(
        403,
        "staff_account_unavailable",
        account.status === "pending_activation"
          ? "该后台账号等待创始人激活。"
          : "该后台账号已停用。",
      );
    }

    await db
      .update(staffAccounts)
      .set({
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: now,
        updatedAt: now,
      })
      .where(eq(staffAccounts.id, account.id));
    await clearSession();
    await clearStaffSession();
    if (account.requiresPasswordReset) {
      await createStaffSession(account.id);
      return {
        staffAccountId: account.id,
        role: account.role,
        redirectTo: "/admin/password",
      };
    }
    const mfa = await getStaffMfaState(account.id);
    const challengeId = await createStaffMfaChallenge({
      staffAccountId: account.id,
      purpose: mfa.enrolled ? "login" : "enrollment",
    });
    return {
      staffAccountId: account.id,
      role: account.role,
      mfaRequired: true,
      redirectTo: `/admin/mfa?challenge=${encodeURIComponent(challengeId)}&mode=${mfa.enrolled ? "verify" : "setup"}`,
    };
  });
}
