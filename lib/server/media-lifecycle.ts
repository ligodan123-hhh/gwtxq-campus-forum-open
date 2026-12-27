import { randomUUID } from "node:crypto";
import { and, eq, inArray, or, sql } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import {
  getDatabase,
  type DatabaseTransaction,
} from "@/lib/server/db/client";
import {
  circles,
  commentMedia,
  contentReconciliationJobs,
  drafts,
  mediaAssets,
  messageMedia,
  postMedia,
  profiles,
  verificationEvidence,
} from "@/lib/server/db/schema";
import { captureProductionEvent } from "@/lib/server/monitoring";
import { deleteMediaObjectSet, r2Configured } from "@/lib/server/r2";

export type MediaReferenceKind =
  | "post"
  | "comment"
  | "message"
  | "profile"
  | "verification"
  | "circle"
  | "draft";

type MediaReader = ReturnType<typeof getDatabase> | DatabaseTransaction;

async function referencesWith(reader: MediaReader, mediaId: string) {
  // Both the pooled connection and a transaction expose the same query surface.
  const db = reader as unknown as ReturnType<typeof getDatabase>;
  const [post, comment, message, profile, verification, circle, draft] = await Promise.all([
    db
      .select({ id: postMedia.postId })
      .from(postMedia)
      .where(eq(postMedia.mediaId, mediaId))
      .limit(1),
    db
      .select({ id: commentMedia.commentId })
      .from(commentMedia)
      .where(eq(commentMedia.mediaId, mediaId))
      .limit(1),
    db
      .select({ id: messageMedia.messageId })
      .from(messageMedia)
      .where(eq(messageMedia.mediaId, mediaId))
      .limit(1),
    db
      .select({ id: profiles.userId })
      .from(profiles)
      .where(
        or(
          eq(profiles.avatarMediaId, mediaId),
          eq(profiles.coverMediaId, mediaId),
        ),
      )
      .limit(1),
    db
      .select({ id: verificationEvidence.requestId })
      .from(verificationEvidence)
      .where(eq(verificationEvidence.mediaId, mediaId))
      .limit(1),
    db
      .select({ id: circles.id })
      .from(circles)
      .where(eq(circles.avatarMediaId, mediaId))
      .limit(1),
    db
      .select({ id: drafts.id })
      .from(drafts)
      .where(sql`${drafts.payload}->'mediaIds' ? ${mediaId}`)
      .limit(1),
  ]);
  const kinds: MediaReferenceKind[] = [];
  if (post.length) kinds.push("post");
  if (comment.length) kinds.push("comment");
  if (message.length) kinds.push("message");
  if (profile.length) kinds.push("profile");
  if (verification.length) kinds.push("verification");
  if (circle.length) kinds.push("circle");
  if (draft.length) kinds.push("draft");
  return kinds;
}

export async function getMediaReferences(mediaId: string) {
  return referencesWith(getDatabase(), mediaId);
}

/**
 * Writers that store a media reference must pass the transaction that writes
 * the reference, so the row lock below covers check and write together. Rows
 * reached through a foreign key are already protected: the FK insert takes its
 * own KEY SHARE lock on `media_assets`, which conflicts with the deletion lock.
 */
export async function assertMediaOwnedAndReady(
  mediaId: string,
  ownerId: string,
  purposes?: string[],
  transaction?: DatabaseTransaction,
) {
  const reader = (transaction ?? getDatabase()) as unknown as ReturnType<
    typeof getDatabase
  >;
  // FOR KEY SHARE outside a transaction only guards the statement, but inside
  // the caller's transaction it blocks a concurrent deletion claim.
  const [asset] = await reader
    .select()
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.id, mediaId),
        eq(mediaAssets.ownerId, ownerId),
        eq(mediaAssets.status, "ready"),
      ),
    )
    .limit(1)
    .for("key share");
  if (!asset || (purposes?.length && !purposes.includes(asset.purpose))) {
    throw new ApiError(
      403,
      "invalid_media",
      "图片不存在、不属于当前账号或用途不正确。",
    );
  }
  return asset;
}

export async function assertMediaUnreferenced(mediaId: string) {
  const references = await getMediaReferences(mediaId);
  if (references.length)
    throw new ApiError(
      409,
      "media_in_use",
      "图片仍被内容、消息或资料使用，不能直接删除。",
    );
}

export type MediaDeletionOutcome =
  | { status: "deleted" }
  | { status: "referenced"; kinds: MediaReferenceKind[] }
  | {
      status: "pending";
      reason: "asset_missing" | "upload_incomplete" | "storage_unavailable";
    };

/** Bounds one cleanup call; the rest stays queued for the scheduled pass. */
const MAX_DELETIONS_PER_CALL = 20;

/**
 * Delete one asset after proving that nothing references it.
 *
 * The transaction takes `FOR UPDATE` on the asset row before the reference
 * check, so a concurrent reference writer either committed earlier (and is
 * counted) or blocks on the row lock: foreign-key inserts wait for their own
 * KEY SHARE lock, and writers using {@link assertMediaOwnedAndReady} with their
 * transaction wait on the shared lock as well. Once the row is deleted a late
 * writer fails with a foreign-key error instead of publishing a reference to an
 * object that no longer exists. The row is removed in the same transaction that
 * removes the storage objects, so a crash rolls both back and the scheduled
 * pass retries; object deletion itself is idempotent.
 */
export async function deleteMediaAssetSafely(
  mediaId: string,
): Promise<MediaDeletionOutcome> {
  if (!r2Configured())
    return { status: "pending", reason: "storage_unavailable" };
  const db = getDatabase();
  return db.transaction(async (tx) => {
    // Storage deletion is irreversible, so the asset row stays locked across it.
    await tx.execute(sql`set local lock_timeout = '5s'`);
    const [asset] = await tx
      .select({
        id: mediaAssets.id,
        objectKey: mediaAssets.objectKey,
        purpose: mediaAssets.purpose,
        status: mediaAssets.status,
      })
      .from(mediaAssets)
      .where(eq(mediaAssets.id, mediaId))
      .limit(1)
      .for("update");
    if (!asset) return { status: "pending", reason: "asset_missing" };
    if (asset.status !== "ready")
      return { status: "pending", reason: "upload_incomplete" };
    const kinds = await referencesWith(tx, mediaId);
    if (kinds.length) return { status: "referenced", kinds };
    await deleteMediaObjectSet(asset.objectKey, asset.purpose);
    await tx.delete(mediaAssets).where(eq(mediaAssets.id, mediaId));
    // The queue row is owned by this subject; leaving it behind would retry a
    // completed deletion forever because the asset row is already gone.
    await tx
      .delete(contentReconciliationJobs)
      .where(
        and(
          eq(contentReconciliationJobs.kind, "media"),
          eq(contentReconciliationJobs.subjectId, mediaId),
        ),
      );
    return { status: "deleted" };
  });
}

export async function cleanupUnreferencedMedia(mediaIds: string[]) {
  const ids = [...new Set(mediaIds.filter(Boolean))];
  const result = {
    deleted: [] as string[],
    referenced: [] as string[],
    pending: [] as string[],
  };
  const db = getDatabase();
  for (let offset = 0; offset < ids.length; offset += 500) {
    const chunk = ids.slice(offset, offset + 500);
    const assets = await db
      .select({ id: mediaAssets.id, status: mediaAssets.status })
      .from(mediaAssets)
      .where(inArray(mediaAssets.id, chunk));
    const byId = new Map(assets.map((asset) => [asset.id, asset]));
    for (const mediaId of chunk) {
      const asset = byId.get(mediaId);
      // A missing asset row does not prove the stored object is gone: the row
      // can be absent after a failed insert, a rolled-back promotion, or a
      // deletion whose transaction has not committed yet. Without the row the
      // object key cannot be derived, so the work stays queued and retried.
      if (!asset) {
        result.pending.push(mediaId);
        continue;
      }
      // An upload that has not been promoted to `ready` may still be writing
      // its objects; never race it with a deletion.
      if (asset.status !== "ready") {
        result.pending.push(mediaId);
        continue;
      }
      if (result.deleted.length >= MAX_DELETIONS_PER_CALL) {
        result.pending.push(mediaId);
        continue;
      }
      try {
        const outcome = await deleteMediaAssetSafely(mediaId);
        if (outcome.status === "deleted") result.deleted.push(mediaId);
        else if (outcome.status === "referenced")
          result.referenced.push(mediaId);
        else result.pending.push(mediaId);
      } catch (error) {
        // A failed or timed-out attempt keeps the asset and the queue row; the
        // scheduled pass retries rather than deleting without proof.
        await captureProductionEvent({
          category: "storage",
          event: "media_deletion_failed",
          result: "failure",
          error,
          metadata: { mediaId },
        });
        result.pending.push(mediaId);
      }
    }
  }
  // Work still needing a later attempt is queued: pending assets may finish an
  // upload or lose a transient lock, referenced assets may lose their last
  // reference through a path that does not call cleanup.
  const queued = [...result.referenced, ...result.pending];
  if (queued.length) {
    await db
      .insert(contentReconciliationJobs)
      .values(
        queued.map((id) => ({
          kind: "media" as const,
          subjectId: id,
          revision: randomUUID(),
        })),
      )
      .onConflictDoNothing();
  }
  return result;
}