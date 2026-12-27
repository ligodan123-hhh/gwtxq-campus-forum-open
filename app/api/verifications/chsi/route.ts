import { randomUUID } from "node:crypto";

import { and, desc, eq, inArray, ne } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import {
  CHSI_CREDENTIAL_TTL_MS,
  CHSI_INSTITUTION,
  encryptChsiCode,
  fingerprintChsiCode,
  isValidChsiCode,
  normalizeChsiCode,
} from "@/lib/server/chsi-credential";
import { getDatabase } from "@/lib/server/db/client";
import {
  chsiVerificationCredentials,
  identityClaims,
  users,
  verificationAuditLogs,
  verificationRequests,
} from "@/lib/server/db/schema";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";

async function parseCode(request: Request) {
  const value = (await request.json()) as { code?: unknown };
  return typeof value.code === "string" ? normalizeChsiCode(value.code) : "";
}
export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    await Promise.all([
      enforceRateLimit({
        key: `chsi-submit:user:${viewer.user.id}`,
        limit: 6,
        windowMs: 30 * 60 * 1_000,
      }),
      enforceRateLimit({
        key: `chsi-submit:ip:${requestIp(request)}`,
        limit: 12,
        windowMs: 30 * 60 * 1_000,
      }),
    ]);
    if (!viewer.user.emailVerified) {
      throw new ApiError(409, "email_verification_required", "请先验证账号邮箱。");
    }

    const code = await parseCode(request);
    if (!isValidChsiCode(code)) {
      throw new ApiError(
        400,
        "chsi_code_invalid",
        "请输入学籍在线验证报告中的 16 位在线验证码，可包含字母或数字。",
      );
    }

    const db = getDatabase();
    const now = new Date();
    const [activeStudentClaim] = await db
      .select({ id: identityClaims.id, expiresAt: identityClaims.expiresAt })
      .from(identityClaims)
      .where(
        and(
          eq(identityClaims.userId, viewer.user.id),
          eq(identityClaims.type, "student"),
          eq(identityClaims.status, "active"),
        ),
      )
      .limit(1);
    if (
      activeStudentClaim &&
      (!activeStudentClaim.expiresAt || activeStudentClaim.expiresAt > now)
    ) {
      throw new ApiError(
        409,
        "student_identity_active",
        "当前广外在校生认证仍在有效期内，无需重复提交。",
      );
    }

    const fingerprint = fingerprintChsiCode(code);
    const matching = await db
      .select({
        request: verificationRequests,
        credential: chsiVerificationCredentials,
      })
      .from(chsiVerificationCredentials)
      .innerJoin(
        verificationRequests,
        eq(verificationRequests.id, chsiVerificationCredentials.requestId),
      )
      .where(eq(chsiVerificationCredentials.fingerprint, fingerprint))
      .orderBy(desc(verificationRequests.createdAt));

    const sameAccountOpen = matching.find(
      (entry) =>
        entry.request.userId === viewer.user.id &&
        ["pending", "needs_changes"].includes(entry.request.status),
    );
    if (sameAccountOpen) {
      return {
        id: sameAccountOpen.request.id,
        status: sameAccountOpen.request.status,
        duplicateReview: sameAccountOpen.credential.credentialStatus === "duplicate_review",
        idempotent: true,
      };
    }

    const [open] = await db
      .select({ id: verificationRequests.id, status: verificationRequests.status })
      .from(verificationRequests)
      .where(
        and(
          eq(verificationRequests.userId, viewer.user.id),
          eq(verificationRequests.type, "student"),
          eq(verificationRequests.method, "chsi_manual"),
          inArray(verificationRequests.status, ["pending", "needs_changes"]),
        ),
      )
      .limit(1);
    if (open?.status === "needs_changes") {
      const encrypted = encryptChsiCode(open.id, code);
      const expiresAt = new Date(now.getTime() + CHSI_CREDENTIAL_TTL_MS);
      const hasOtherAccountMatch = matching.some(
        (entry) => entry.request.userId !== viewer.user.id,
      );
      await db.transaction(async (tx) => {
        await tx.update(verificationRequests).set({
          status: "pending",
          reviewNote: "",
          reviewerId: null,
          reviewerStaffId: null,
          submittedAt: now,
          decidedAt: null,
          updatedAt: now,
        }).where(eq(verificationRequests.id, open.id));
        await tx.insert(chsiVerificationCredentials).values({
          requestId: open.id,
          encryptedCredential: encrypted.encryptedCredential,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: encrypted.keyVersion,
          fingerprint: encrypted.fingerprint,
          credentialStatus: hasOtherAccountMatch ? "duplicate_review" : "pending",
          expiresAt,
          clearAfter: null,
          revealedAt: null,
          revealedByStaffId: null,
          updatedAt: now,
        }).onConflictDoUpdate({
          target: chsiVerificationCredentials.requestId,
          set: {
            encryptedCredential: encrypted.encryptedCredential,
            iv: encrypted.iv,
            authTag: encrypted.authTag,
            keyVersion: encrypted.keyVersion,
            fingerprint: encrypted.fingerprint,
            credentialStatus: hasOtherAccountMatch ? "duplicate_review" : "pending",
            expiresAt,
            clearAfter: null,
            revealedAt: null,
            revealedByStaffId: null,
            updatedAt: now,
          },
        });
        await tx.insert(verificationAuditLogs).values({
          requestId: open.id,
          actorId: viewer.user.id,
          action: "chsi_resubmitted",
          note: hasOtherAccountMatch
            ? "用户重新提交验证码，检测到重复报告指纹并转人工复核。"
            : "用户按审核说明重新提交在线验证码。",
        });
        if (viewer.user.campusAccessStatus !== "approved") {
          await tx.update(users).set({
            campusAccessStatus: "pending",
            updatedAt: now,
          }).where(and(
            eq(users.id, viewer.user.id),
            ne(users.campusAccessStatus, "approved"),
          ));
        }
      });
      return {
        id: open.id,
        status: "pending",
        duplicateReview: hasOtherAccountMatch,
        idempotent: false,
        resubmitted: true,
      };
    }
    if (open) {
      throw new ApiError(
        409,
        "verification_pending",
        "已有另一份在校生认证申请正在处理，请等待结果或按提示补充。",
      );
    }

    const hasOtherAccountMatch = matching.some(
      (entry) => entry.request.userId !== viewer.user.id,
    );
    const requestId = randomUUID();
    const encrypted = encryptChsiCode(requestId, code);
    const expiresAt = new Date(now.getTime() + CHSI_CREDENTIAL_TTL_MS);
    await db.transaction(async (tx) => {
      await tx.insert(verificationRequests).values({
        id: requestId,
        userId: viewer.user.id,
        type: "student",
        organizationId: null,
        method: "chsi_manual",
        evidenceType: "chsi_online_verification",
        campusEmail: viewer.user.email,
        institution: CHSI_INSTITUTION,
        college: "",
        year: "",
        stage: "undergraduate",
        status: "pending",
        submittedAt: now,
      });
      await tx.insert(chsiVerificationCredentials).values({
        requestId,
        encryptedCredential: encrypted.encryptedCredential,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        fingerprint: encrypted.fingerprint,
        credentialStatus: hasOtherAccountMatch ? "duplicate_review" : "pending",
        expiresAt,
      });
      await tx.insert(verificationAuditLogs).values({
        requestId,
        actorId: viewer.user.id,
        action: hasOtherAccountMatch
          ? "chsi_submitted_duplicate_review"
          : "chsi_submitted",
        note: hasOtherAccountMatch
          ? "检测到报告指纹曾用于其他账号，转人工重复核验。"
          : "已提交临时在线验证码，等待人工核验。",
      });
      if (viewer.user.campusAccessStatus !== "approved") {
        await tx
          .update(users)
          .set({ campusAccessStatus: "pending", updatedAt: now })
          .where(
            and(
              eq(users.id, viewer.user.id),
              ne(users.campusAccessStatus, "approved"),
            ),
          );
      }
    });

    return {
      id: requestId,
      status: "pending",
      duplicateReview: hasOtherAccountMatch,
      idempotent: false,
    };
  });
}
