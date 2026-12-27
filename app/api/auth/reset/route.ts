import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { hashPassword, hashSecret, randomSixDigitCode } from "@/lib/server/auth/password";
import { emailSchema, passwordSchema } from "@/lib/server/auth/schemas";
import { getDatabase } from "@/lib/server/db/client";
import { pushTokens, sessions, users, verificationCodes } from "@/lib/server/db/schema";
import { testCodesEnabled } from "@/lib/server/test-mode";
import {
  assertEmailDeliveryAvailable,
  deliverVerificationCode,
} from "@/lib/server/email-delivery";
import {
  AUTH_SECURITY_POLICY,
  cooldownApiError,
  enforceAuthRateLimits,
} from "@/lib/server/rate-limit";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request"), email: emailSchema }),
  z.object({ action: z.literal("confirm"), email: emailSchema, code: z.string().regex(/^\d{6}$/), password: passwordSchema }),
]);

export async function POST(request: Request) {
  return withApi(async () => {
    const input = schema.parse(await request.json());
    const testMode = testCodesEnabled();
    const rateLimitPrefix = input.action === "request"
      ? "password_reset_request"
      : "password_reset_confirm";
    await enforceAuthRateLimits({
      request,
      testMode,
      attempts: [
        { policy: `${rateLimitPrefix}_ip` },
        { policy: `${rateLimitPrefix}_device` },
        ...(input.action === "confirm"
          ? [{ policy: "password_reset_confirm_email" as const, subject: input.email }]
          : []),
      ],
    });
    const db = getDatabase();
    const [user] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    if (!user) {
      if (input.action === "request") {
        await enforceAuthRateLimits({
          request,
          testMode,
          attempts: [{ policy: "password_reset_request_email", subject: input.email }],
        });
      }
      return { accepted: true };
    }
    if (input.action === "request") {
      assertEmailDeliveryAvailable();
      const [recent] = await db
        .select({ createdAt: verificationCodes.createdAt })
        .from(verificationCodes)
        .where(
          and(
            eq(verificationCodes.userId, user.id),
            eq(verificationCodes.kind, "password_reset"),
            isNull(verificationCodes.usedAt),
            gt(
              verificationCodes.createdAt,
              new Date(Date.now() - AUTH_SECURITY_POLICY.verificationResendIntervalMs),
            ),
          ),
        )
        .limit(1);
      if (recent) {
        throw cooldownApiError({
          resetAt: new Date(
            recent.createdAt.getTime() +
              AUTH_SECURITY_POLICY.verificationResendIntervalMs,
          ),
          message: "请等待倒计时结束后再重新获取验证码。",
          policyId: "password_reset_resend_interval",
        });
      }
      await enforceAuthRateLimits({
        request,
        testMode,
        attempts: [{ policy: "password_reset_request_email", subject: input.email }],
      });
      const code = randomSixDigitCode();
      const [record] = await db
        .insert(verificationCodes)
        .values({ userId: user.id, kind: "password_reset", codeHash: hashSecret(code), expiresAt: new Date(Date.now() + AUTH_SECURITY_POLICY.verificationCodeTtlMs) })
        .returning({ id: verificationCodes.id });
      try {
        await deliverVerificationCode({
          to: input.email,
          code,
          purpose: "password_reset",
        });
      } catch (error) {
        if (record) {
          await db
            .update(verificationCodes)
            .set({ usedAt: new Date() })
            .where(eq(verificationCodes.id, record.id));
        }
        throw error;
      }
      return { accepted: true, ...(testCodesEnabled() ? { testCode: code } : {}) };
    }
    await db.transaction(async (tx) => {
      // Serialize consumption with other resets and web session creation. The
      // verification must happen after the lock, rather than on a stale read.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for("no key update");
      const [record] = await tx.select().from(verificationCodes)
        .where(and(eq(verificationCodes.userId, user.id), eq(verificationCodes.kind, "password_reset"), isNull(verificationCodes.usedAt)))
        .orderBy(desc(verificationCodes.createdAt)).limit(1);
      if (!record || record.codeHash !== hashSecret(input.code) || record.expiresAt.getTime() < Date.now()) throw new ApiError(400, "invalid_code", "验证码不正确或已过期。" );
      await tx.update(users).set({ passwordHash: await hashPassword(input.password), requiresPasswordReset: false, updatedAt: new Date() }).where(eq(users.id, user.id));
      await tx.update(verificationCodes).set({ usedAt: new Date() }).where(and(
        eq(verificationCodes.userId, user.id), eq(verificationCodes.kind, "password_reset"), isNull(verificationCodes.usedAt),
      ));
      // Account recovery must also evict previously issued web/mobile tokens.
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
      await tx.delete(pushTokens).where(eq(pushTokens.userId, user.id));
    });
    return { reset: true };
  });
}
