import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { hashSecret, randomSixDigitCode } from "@/lib/server/auth/password";
import { emailSchema } from "@/lib/server/auth/schemas";
import { getDatabase } from "@/lib/server/db/client";
import {
  registrationChallenges,
  users,
  verificationCodes,
} from "@/lib/server/db/schema";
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

const resendSchema = z.object({
  email: emailSchema,
  challengeId: z.uuid().optional(),
});

export async function POST(request: Request) {
  return withApi(async (timing) => {
    const input = resendSchema.parse(await request.json());
    const testMode = testCodesEnabled();
    await timing.measure("rate_limit", () =>
      enforceAuthRateLimits({
        request,
        testMode,
        attempts: [
          { policy: "verification_resend_ip" },
          { policy: "verification_resend_device" },
        ],
      }),
    );
    const db = getDatabase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (input.challengeId) {
      const [challenge] = await db
        .select({ id: registrationChallenges.id })
        .from(registrationChallenges)
        .where(
          and(
            eq(registrationChallenges.id, input.challengeId),
            eq(registrationChallenges.email, input.email),
            isNull(registrationChallenges.consumedAt),
          ),
        )
        .limit(1);
      if (!challenge || user) {
        await enforceAuthRateLimits({
          request,
          testMode,
          attempts: [
            { policy: "verification_resend_email", subject: input.email },
          ],
        });
        return { sent: true };
      }
      assertEmailDeliveryAvailable();
      const [recent] = await db
        .select({ createdAt: registrationChallenges.createdAt })
        .from(registrationChallenges)
        .where(
          and(
            eq(registrationChallenges.email, input.email),
            isNull(registrationChallenges.consumedAt),
            gt(
              registrationChallenges.createdAt,
              new Date(
                Date.now() -
                  AUTH_SECURITY_POLICY.verificationResendIntervalMs,
              ),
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
          policyId: "verification_resend_interval",
        });
      }
      await enforceAuthRateLimits({
        request,
        testMode,
        attempts: [
          { policy: "verification_resend_email", subject: input.email },
        ],
      });
      const code = randomSixDigitCode();
      const [created] = await db
        .insert(registrationChallenges)
        .values({
          email: input.email,
          codeHash: hashSecret(code),
          expiresAt: new Date(
            Date.now() + AUTH_SECURITY_POLICY.verificationCodeTtlMs,
          ),
        })
        .returning({ id: registrationChallenges.id });
      if (!created) {
        throw new ApiError(500, "challenge_not_created", "暂时无法发送验证码，请稍后重试。");
      }
      try {
        await timing.measure("email", () =>
          deliverVerificationCode({
            to: input.email,
            code,
            purpose: "account",
          }),
        );
      } catch (error) {
        await db
          .delete(registrationChallenges)
          .where(eq(registrationChallenges.id, created.id));
        throw error;
      }
      await db
        .update(registrationChallenges)
        .set({ consumedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(registrationChallenges.email, input.email),
            ne(registrationChallenges.id, created.id),
            isNull(registrationChallenges.consumedAt),
          ),
        );
      return {
        sent: true,
        challengeId: created.id,
        ...(testMode ? { testCode: code } : {}),
      };
    }

    if (!user || user.emailVerified) {
      await enforceAuthRateLimits({
        request,
        testMode,
        attempts: [
          { policy: "verification_resend_email", subject: input.email },
        ],
      });
      return { sent: true };
    }
    assertEmailDeliveryAvailable();
    const [recent] = await db
      .select({ createdAt: verificationCodes.createdAt })
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.userId, user.id),
          eq(verificationCodes.kind, "email"),
          isNull(verificationCodes.usedAt),
          gt(
            verificationCodes.createdAt,
            new Date(
              Date.now() -
                AUTH_SECURITY_POLICY.verificationResendIntervalMs,
            ),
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
        policyId: "verification_resend_interval",
      });
    }
    await enforceAuthRateLimits({
      request,
      testMode,
      attempts: [
        { policy: "verification_resend_email", subject: input.email },
      ],
    });
    const code = randomSixDigitCode();
    const [record] = await db
      .insert(verificationCodes)
      .values({
        userId: user.id,
        kind: "email",
        codeHash: hashSecret(code),
        expiresAt: new Date(
          Date.now() + AUTH_SECURITY_POLICY.verificationCodeTtlMs,
        ),
      })
      .returning({ id: verificationCodes.id });
    try {
      await timing.measure("email", () =>
        deliverVerificationCode({
          to: input.email,
          code,
          purpose: "account",
        }),
      );
    } catch (error) {
      if (record) {
        await db
          .update(verificationCodes)
          .set({ usedAt: new Date() })
          .where(eq(verificationCodes.id, record.id));
      }
      throw error;
    }
    return { sent: true, ...(testMode ? { testCode: code } : {}) };
  });
}
