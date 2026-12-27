import { eq, or } from "drizzle-orm";

import { withApi, ApiError } from "@/lib/server/api-response";
import { verifyPassword } from "@/lib/server/auth/password";
import { loginSchema } from "@/lib/server/auth/schemas";
import {
  clearMobileSession,
  createMobileSession,
  parseBearerToken,
} from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { staffAccounts, users } from "@/lib/server/db/schema";
import {
  clearAuthAccountRateLimit,
  enforceAuthRateLimits,
} from "@/lib/server/rate-limit";

/**
 * Native-app login. Mirrors /api/auth/login exactly in validation, rate limits
 * and account-state checks, but returns a bearer token instead of setting a
 * cookie. Safe to call alongside the web flow: it creates a "mobile" audience
 * session, so an app login never evicts the user's browser session.
 */
export async function POST(request: Request) {
  return withApi(async () => {
    const input = loginSchema.parse(await request.json());
    const normalized = input.identifier.toLowerCase();
    // Rotate any previous mobile token presented by the same device so a
    // re-login cannot leave two live app sessions behind.
    const presented = parseBearerToken(request.headers.get("authorization"));
    if (presented) await clearMobileSession(presented);

    const localAcceptance = ["local", "local-test"].includes(
      process.env.APP_ENV ?? "",
    );
    await enforceAuthRateLimits({
      request,
      testMode: localAcceptance,
      attempts: [{ policy: "login_ip" }, { policy: "login_device" }],
    });
    const db = getDatabase();
    const [[user], [staffAccountByEmail]] = await Promise.all([
      db
        .select()
        .from(users)
        .where(or(eq(users.email, normalized), eq(users.handle, normalized)))
        .limit(1),
      db
        .select({
          id: staffAccounts.id,
          passwordHash: staffAccounts.passwordHash,
        })
        .from(staffAccounts)
        .where(eq(staffAccounts.email, normalized))
        .limit(1),
    ]);
    if (
      staffAccountByEmail &&
      (await verifyPassword(input.password, staffAccountByEmail.passwordHash))
    ) {
      await clearAuthAccountRateLimit("login_account", normalized);
      throw new ApiError(
        403,
        "staff_account_separate",
        "这是独立后台账号，请从平台治理后台入口登录。",
      );
    }
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      await enforceAuthRateLimits({
        request,
        testMode: localAcceptance,
        attempts: [{ policy: "login_account", subject: normalized }],
      });
      throw new ApiError(401, "invalid_credentials", "账号或密码不正确。");
    }
    await clearAuthAccountRateLimit("login_account", normalized);
    const [staffAccount] = await db
      .select({ id: staffAccounts.id })
      .from(staffAccounts)
      .where(
        or(
          eq(staffAccounts.legacyUserId, user.id),
          eq(staffAccounts.email, user.email),
        ),
      )
      .limit(1);
    if (staffAccount) {
      throw new ApiError(
        403,
        "staff_account_separate",
        "这是独立后台账号，请从平台治理后台入口登录。",
      );
    }
    if (!user.emailVerified) {
      throw new ApiError(
        403,
        "email_unverified",
        "账号已经创建，只差邮箱验证。",
        { email: user.email },
      );
    }
    if (user.requiresPasswordReset) {
      throw new ApiError(
        403,
        "password_reset_required",
        "该账号需要先重设密码。",
      );
    }
    const { token, expiresAt } = await createMobileSession(user.id, user.passwordHash);
    return {
      userId: user.id,
      token,
      expiresAt: expiresAt.toISOString(),
    };
  });
}
