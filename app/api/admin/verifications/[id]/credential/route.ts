import { eq } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  CHSI_OFFICIAL_VERIFICATION_URL,
  decryptChsiCode,
} from "@/lib/server/chsi-credential";
import { getDatabase } from "@/lib/server/db/client";
import {
  chsiVerificationCredentials,
  platformAuditLogs,
  verificationAuditLogs,
  verificationRequests,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("verification.review");
    const { id } = await params;
    const db = getDatabase();
    const [row] = await db
      .select({
        request: verificationRequests,
        credential: chsiVerificationCredentials,
      })
      .from(verificationRequests)
      .innerJoin(
        chsiVerificationCredentials,
        eq(chsiVerificationCredentials.requestId, verificationRequests.id),
      )
      .where(eq(verificationRequests.id, id))
      .limit(1);
    if (!row || row.request.method !== "chsi_manual") {
      throw new ApiError(404, "chsi_credential_not_found", "临时核验凭证不存在。");
    }
    if (
      !row.credential.encryptedCredential ||
      !row.credential.iv ||
      !row.credential.authTag ||
      row.credential.expiresAt <= new Date()
    ) {
      throw new ApiError(410, "chsi_credential_unavailable", "临时凭证已清理或过期。");
    }

    const code = decryptChsiCode(id, {
      encryptedCredential: row.credential.encryptedCredential,
      iv: row.credential.iv,
      authTag: row.credential.authTag,
      keyVersion: row.credential.keyVersion,
    });
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(chsiVerificationCredentials)
        .set({
          credentialStatus: "revealed",
          revealedAt: now,
          revealedByStaffId: staff.staffAccount.id,
          updatedAt: now,
        })
        .where(eq(chsiVerificationCredentials.requestId, id));
      await tx.insert(verificationAuditLogs).values({
        requestId: id,
        actorStaffId: staff.staffAccount.id,
        action: "chsi_credential_revealed",
        note: "审核人员显式查看了临时在线验证码。",
      });
      await tx.insert(platformAuditLogs).values({
        actorStaffId: staff.staffAccount.id,
        capability: "verification.review",
        action: "verification.chsi_credential_revealed",
        targetType: "verification_request",
        targetId: id,
        reason: "人工核验学信网在线验证报告",
        metadata: { credentialStatus: row.credential.credentialStatus },
      });
    });
    return { code, officialUrl: CHSI_OFFICIAL_VERIFICATION_URL };
  });
}
