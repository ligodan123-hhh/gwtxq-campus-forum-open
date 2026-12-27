import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { withApi, ApiError } from "@/lib/server/api-response";
import { hashSecret } from "@/lib/server/auth/password";
import {
  createRegistrationProof,
  REGISTRATION_PROOF_TTL_MS,
  setRegistrationProofCookie,
} from "@/lib/server/auth/registration-proof";
import { verifySchema } from "@/lib/server/auth/schemas";
import {
  clearSession,
  clearStaffSession,
  createSession,
} from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  registrationChallenges,
  users,
  verificationCodes,
} from "@/lib/server/db/schema";
import { isCampusEmail } from "@/lib/server/identity";
import { enforceAuthRateLimits } from "@/lib/server/rate-limit";
import { testCodesEnabled } from "@/lib/server/test-mode";

export async function POST(request: Request) {
  return withApi(async (timing) => {
    const input = verifySchema.parse(await request.json());
    const testMode = testCodesEnabled();
    await timing.measure("rate_limit", () =>
      enforceAuthRateLimits({
        request,
        testMode,
        attempts: [
          { policy: "verification_submit_ip" },
          { policy: "verification_submit_device" },
          { policy: "verification_submit_email", subject: input.email },
        ],
      }),
    );
    const db = getDatabase();

    if (input.challengeId) {
      const proof = createRegistrationProof();
      const proofExpiresAt = new Date(Date.now() + REGISTRATION_PROOF_TTL_MS);
      await timing.measure("db", () =>
        db.transaction(async (tx) => {
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext(${`registration:${input.challengeId}`}))`,
          );
          const [challenge] = await tx
            .select()
            .from(registrationChallenges)
            .where(
              and(
                eq(registrationChallenges.id, input.challengeId!),
                eq(registrationChallenges.email, input.email),
              ),
            )
            .limit(1);
          const valid =
            challenge &&
            !challenge.consumedAt &&
            challenge.codeHash === hashSecret(input.code) &&
            challenge.expiresAt.getTime() >= Date.now();
          if (!valid) {
            if (challenge && !challenge.consumedAt) {
              await tx
                .update(registrationChallenges)
                .set({
                  failedAttempts: challenge.failedAttempts + 1,
                  updatedAt: new Date(),
                })
                .where(eq(registrationChallenges.id, challenge.id));
            }
            throw new ApiError(400, "invalid_code", "验证码不正确或已过期。");
          }
          await tx
            .update(registrationChallenges)
            .set({
              verifiedAt: challenge.verifiedAt ?? new Date(),
              proofHash: proof.tokenHash,
              proofExpiresAt,
              updatedAt: new Date(),
            })
            .where(eq(registrationChallenges.id, challenge.id));
        }),
      );
      await setRegistrationProofCookie(
        input.challengeId,
        proof.token,
        proofExpiresAt,
      );
      return {
        verified: true,
        registrationReady: true,
        campusEmailVerified: isCampusEmail(input.email),
        campusVerified: false,
        campusAccessStatus: "unverified",
        // The native client has no cookie jar; the proof token is returned so it
        // can be echoed back to the register/complete step. Web ignores it.
        proofToken: proof.token,
      };
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);
    if (!user) {
      throw new ApiError(400, "invalid_code", "验证码不正确或已过期。");
    }
    const [record] = await db
      .select()
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.userId, user.id),
          eq(verificationCodes.kind, "email"),
          isNull(verificationCodes.usedAt),
        ),
      )
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1);
    if (
      !record ||
      record.codeHash !== hashSecret(input.code) ||
      record.expiresAt.getTime() < Date.now()
    ) {
      throw new ApiError(400, "invalid_code", "验证码不正确或已过期。");
    }

    const campusEligible = isCampusEmail(input.email);
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          emailVerified: true,
          campusEmailVerified: campusEligible,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));
      await tx
        .update(verificationCodes)
        .set({ usedAt: new Date() })
        .where(eq(verificationCodes.id, record.id));
    });
    await clearStaffSession();
    await clearSession();
    await createSession(user.id);
    return {
      verified: true,
      campusEmailVerified: campusEligible,
      campusVerified: false,
      campusAccessStatus: "unverified",
    };
  });
}
