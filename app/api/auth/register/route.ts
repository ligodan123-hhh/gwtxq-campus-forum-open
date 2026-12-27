import { and, eq, isNull, ne, sql } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { isRegistrationOpen } from "@/lib/runtime-config";
import { hashSecret, randomSixDigitCode } from "@/lib/server/auth/password";
import { registerSchema } from "@/lib/server/auth/schemas";
import { getDatabase } from "@/lib/server/db/client";
import {
  registrationChallenges,
} from "@/lib/server/db/schema";
import {
  assertEmailDeliveryAvailable,
  deliverVerificationCode,
} from "@/lib/server/email-delivery";
import { isCampusEmail } from "@/lib/server/identity";
import {
  AUTH_SECURITY_POLICY,
  enforceAuthRateLimits,
} from "@/lib/server/rate-limit";
import { testCodesEnabled } from "@/lib/server/test-mode";

export async function POST(request: Request) {
  return withApi(async (timing) => {
    if (!isRegistrationOpen()) {
      throw new ApiError(
        403,
        "registration_closed",
        "当前暂未开放新用户注册，请稍后再试。",
      );
    }
    const input = registerSchema.parse(await request.json());
    assertEmailDeliveryAvailable();
    const testMode = testCodesEnabled();
    await timing.measure("rate_limit", () =>
      enforceAuthRateLimits({
        request,
        testMode,
        attempts: [
          { policy: "registration_ip" },
          { policy: "registration_device" },
          { policy: "registration_email", subject: input.email },
        ],
      }),
    );

    const db = getDatabase();
    const code = randomSixDigitCode();
    const challenge = await timing.measure("db", () =>
      db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`account-email:${input.email}`}))`,
        );
        // 这里不再提前判断「邮箱是否已注册」：验证码发送前就告诉请求方某个邮箱
        // 是否存在，相当于开放账号枚举。是否已注册只在验证码校验通过之后
        // （register/complete）才告知，那时请求方已经证明拥有该邮箱。
        const [created] = await tx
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
          throw new ApiError(500, "challenge_not_created", "暂时无法开始注册，请稍后重试。");
        }
        return created;
      }),
    );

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
        .where(eq(registrationChallenges.id, challenge.id));
      throw error;
    }

    await db
      .update(registrationChallenges)
      .set({ consumedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(registrationChallenges.email, input.email),
          ne(registrationChallenges.id, challenge.id),
          isNull(registrationChallenges.consumedAt),
        ),
      );

    return {
      challengeId: challenge.id,
      email: input.email,
      deliveryStatus: "sent" as const,
      campusDomainEligible: isCampusEmail(input.email),
      ...(testMode ? { testCode: code } : {}),
    };
  });
}
