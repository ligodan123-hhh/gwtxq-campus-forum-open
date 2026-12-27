import { eq, or, sql } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { hashPassword } from "@/lib/server/auth/password";
import {
  clearRegistrationProofCookie,
  readRegistrationProofCookie,
  registrationProofMatches,
} from "@/lib/server/auth/registration-proof";
import { completeRegistrationSchema } from "@/lib/server/auth/schemas";
import {
  clearSession,
  clearStaffSession,
  createSession,
} from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  communityAccounts,
  profiles,
  registrationChallenges,
  staffAccounts,
  userPreferences,
  users,
} from "@/lib/server/db/schema";
import { isCampusEmail } from "@/lib/server/identity";

function assertUsableProof(
  challenge: typeof registrationChallenges.$inferSelect | undefined,
  token: string | null,
) {
  if (
    !challenge ||
    !token ||
    !challenge.verifiedAt ||
    !challenge.proofHash ||
    !challenge.proofExpiresAt ||
    challenge.proofExpiresAt.getTime() < Date.now() ||
    !registrationProofMatches(token, challenge.proofHash)
  ) {
    throw new ApiError(
      401,
      "registration_proof_invalid",
      "邮箱验证已失效，请重新获取验证码。",
    );
  }
}

export async function POST(request: Request) {
  return withApi(async (timing) => {
    const input = completeRegistrationSchema.parse(await request.json());
    // Web carries the proof in an httpOnly cookie; the native app has no cookie
    // jar, so it echoes the token the verify step returned in its JSON body.
    const token =
      (await readRegistrationProofCookie(input.challengeId)) ??
      input.proofToken ??
      null;
    const db = getDatabase();
    const [preview] = await timing.measure("db", () =>
      db
        .select()
        .from(registrationChallenges)
        .where(eq(registrationChallenges.id, input.challengeId))
        .limit(1),
    );
    assertUsableProof(preview, token);

    const passwordHash = await timing.measure("password", () =>
      hashPassword(input.password),
    );
    const userId = await timing.measure("db", () =>
      db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`registration:${input.challengeId}`}))`,
        );
        const [challenge] = await tx
          .select()
          .from(registrationChallenges)
          .where(eq(registrationChallenges.id, input.challengeId))
          .limit(1);
        assertUsableProof(challenge, token);

        if (challenge.consumedAt && challenge.completedUserId) {
          return challenge.completedUserId;
        }
        if (challenge.consumedAt) {
          throw new ApiError(409, "registration_consumed", "这次注册已经处理，请重新登录。");
        }

        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`account-email:${challenge.email}`}))`,
        );
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`account-handle:${input.handle}`}))`,
        );
        const [duplicate, staffDuplicate] = await Promise.all([
          tx
            .select({ id: users.id, email: users.email, handle: users.handle })
            .from(users)
            .where(
              or(
                eq(users.email, challenge.email),
                eq(users.handle, input.handle),
              ),
            )
            .limit(1)
            .then((rows) => rows[0]),
          tx
            .select({ id: staffAccounts.id })
            .from(staffAccounts)
            .where(eq(staffAccounts.email, challenge.email))
            .limit(1)
            .then((rows) => rows[0]),
        ]);
        if (staffDuplicate || duplicate?.email === challenge.email) {
          // 邮箱所有权已经通过验证码确认，这里可以给出可操作的指引，但仍不透露账号细节。
          throw new ApiError(
            409,
            "account_exists",
            "这个邮箱已经有账号了。请回登录页用密码登录；忘记密码可以点「忘记密码」重置。",
          );
        }
        if (duplicate?.handle === input.handle) {
          throw new ApiError(
            409,
            "username_taken",
            "该用户名刚刚已被使用，请重新选择。",
          );
        }

        const [user] = await tx
          .insert(users)
          .values({
            email: challenge.email,
            handle: input.handle,
            passwordHash,
            emailVerified: true,
            campusEmailVerified: isCampusEmail(challenge.email),
          })
          .returning({ id: users.id });
        if (!user) {
          throw new ApiError(500, "account_not_created", "暂时无法创建账号，请稍后重试。");
        }
        await tx.insert(profiles).values({
          userId: user.id,
          nickname: input.nickname,
          initials: input.nickname.slice(0, 1),
          gender: "unspecified",
        });
        await tx.insert(userPreferences).values({ userId: user.id });
        await tx
          .insert(communityAccounts)
          .values({ kind: "person", userId: user.id });
        await tx
          .update(registrationChallenges)
          .set({
            consumedAt: new Date(),
            completedUserId: user.id,
            updatedAt: new Date(),
          })
          .where(eq(registrationChallenges.id, challenge.id));
        return user.id;
      }),
    );

    await clearStaffSession();
    await clearSession();
    await createSession(userId);
    await clearRegistrationProofCookie();
    return { userId, created: true };
  });
}
