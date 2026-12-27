import { and, inArray, lt, lte, or, eq } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  verificationEvidence,
  verificationRequests,
  chsiVerificationCredentials,
  registrationChallenges,
} from "@/lib/server/db/schema";
import { authorizeInternalJob } from "@/lib/server/internal-jobs";
import { cleanupUnreferencedMedia } from "@/lib/server/media-lifecycle";

export async function POST(request: Request) {
  return withApi(async () => {
    authorizeInternalJob(request);
    const db = getDatabase();
    const now = new Date();
    const registrationChallengeCutoff = new Date(now.getTime() - 86_400_000);
    const removedRegistrationChallenges = await db
      .delete(registrationChallenges)
      .where(lt(registrationChallenges.expiresAt, registrationChallengeCutoff))
      .returning({ id: registrationChallenges.id });
    const expiredCredentials = await db
      .select({ requestId: chsiVerificationCredentials.requestId })
      .from(chsiVerificationCredentials)
      .where(
        or(
          lte(chsiVerificationCredentials.expiresAt, now),
          lte(chsiVerificationCredentials.clearAfter, now),
        ),
      );
    if (expiredCredentials.length) {
      const credentialRequestIds = expiredCredentials.map((item) => item.requestId);
      await db.transaction(async (tx) => {
        await tx
          .update(chsiVerificationCredentials)
          .set({
            encryptedCredential: null,
            iv: null,
            authTag: null,
            credentialStatus: "expired",
            updatedAt: now,
          })
          .where(inArray(chsiVerificationCredentials.requestId, credentialRequestIds));
        await tx
          .update(verificationRequests)
          .set({
            status: "rejected",
            reviewNote: "临时在线验证码已过期，请重新申请。",
            decidedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              inArray(verificationRequests.id, credentialRequestIds),
              eq(verificationRequests.status, "pending"),
            ),
          );
      });
    }
    const cutoff = new Date(Date.now() - 30 * 86_400_000);
    const requests = await db
      .select({ id: verificationRequests.id })
      .from(verificationRequests)
      .where(
        and(
          inArray(verificationRequests.status, [
            "approved",
            "rejected",
            "revoked",
          ]),
          lt(verificationRequests.decidedAt, cutoff),
        ),
      );
    if (!requests.length)
      return {
        requests: 0,
        chsiCredentials: expiredCredentials.length,
        registrationChallenges: removedRegistrationChallenges.length,
        media: { deleted: [], referenced: [], pending: [] },
      };
    const ids = requests.map((item) => item.id);
    const evidence = await db
      .select()
      .from(verificationEvidence)
      .where(inArray(verificationEvidence.requestId, ids));
    // Durable enqueue first, destructive delete second. If this route dies
    // between the two steps the evidence rows still exist and the queued media
    // work is idempotent, so a retry loses nothing. Dropping the association
    // first would leave an orphaned object with no record of why it existed.
    const media = await cleanupUnreferencedMedia(
      evidence.map((item) => item.mediaId),
    );
    // Only a confirmed object deletion retires the association; pending or
    // still-referenced media keeps its evidence row for the next pass.
    const deleted = new Set(media.deleted);
    const removableEvidence = evidence.filter((item) =>
      deleted.has(item.mediaId),
    );
    if (removableEvidence.length) {
      await db
        .delete(verificationEvidence)
        .where(
          inArray(
            verificationEvidence.mediaId,
            removableEvidence.map((item) => item.mediaId),
          ),
        );
    }
    return {
      requests: ids.length,
      chsiCredentials: expiredCredentials.length,
      registrationChallenges: removedRegistrationChallenges.length,
      media,
    };
  });
}

export const GET = POST;
