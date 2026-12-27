import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, lte, or, sql } from "drizzle-orm";

import { evaluateBadgesForUser } from "@/lib/server/badge-engine";
import { getDatabase, type DatabaseTransaction } from "@/lib/server/db/client";
import { contentReconciliationJobs, users } from "@/lib/server/db/schema";
import { reconcileGrowthForUser } from "@/lib/server/growth";
import { cleanupUnreferencedMedia } from "@/lib/server/media-lifecycle";
import { captureProductionEvent } from "@/lib/server/monitoring";

export type ContentReconciliationKey = { kind: "user" | "media"; subjectId: string };
type UnlockedBadge = { badgeId: string; level: number };
type ReconciliationResult = { pending: boolean; newlyUnlocked: UnlockedBadge[] };

/** Record the work in the same transaction as the underlying content change. */
export async function enqueueContentReconciliation(tx: DatabaseTransaction, keys: ContentReconciliationKey[]) {
  const ordered = [...new Map(keys.map(key => [`${key.kind}:${key.subjectId}`, key])).values()]
    .sort((a, b) => `${a.kind}:${a.subjectId}`.localeCompare(`${b.kind}:${b.subjectId}`));
  // A deterministic order reduces deadlocks when two posts affect the same users.
  for (let offset = 0; offset < ordered.length; offset += 500) {
    await tx.insert(contentReconciliationJobs).values(ordered.slice(offset, offset + 500).map(key => ({
      ...key, revision: randomUUID(),
    }))).onConflictDoUpdate({
      target: [contentReconciliationJobs.kind, contentReconciliationJobs.subjectId],
      set: { revision: sql`excluded.revision`, nextAttemptAt: sql`now()`, updatedAt: sql`now()` },
    });
  }
}

/** A lease expires on process death; revision checks preserve newer work. */
export async function processContentReconciliation(key: ContentReconciliationKey): Promise<ReconciliationResult> {
  const db = getDatabase();
  const claimToken = randomUUID();
  const matching = and(eq(contentReconciliationJobs.kind, key.kind), eq(contentReconciliationJobs.subjectId, key.subjectId));
  const [claim] = await db.update(contentReconciliationJobs).set({
    claimToken,
    claimUntil: sql`now() + interval '2 minutes'`,
    attempts: sql`${contentReconciliationJobs.attempts} + 1`,
    updatedAt: sql`now()`,
  }).where(and(
    matching,
    lte(contentReconciliationJobs.nextAttemptAt, sql`now()`),
    or(isNull(contentReconciliationJobs.claimUntil), lte(contentReconciliationJobs.claimUntil, sql`now()`)),
  )).returning();
  if (!claim) {
    const [remaining] = await db.select({ subjectId: contentReconciliationJobs.subjectId })
      .from(contentReconciliationJobs).where(matching).limit(1);
    return { pending: Boolean(remaining), newlyUnlocked: [] };
  }
  let newlyUnlocked: UnlockedBadge[] = [];
  try {
    if (key.kind === "user") {
      // The account row is the serialization point with account deletion:
      // deletion takes the exclusive lock, this pass takes a shared lock and
      // refuses to write derived data once the account is gone. The lock is
      // held until the derived writes finish so a deletion that starts now
      // cannot interleave with them.
      const outcome = await db.transaction(async (tx) => {
        // Bound the wait: the scheduled pass must not hang behind an
        // account-deletion transaction for longer than its own budget.
        await tx.execute(sql`set local lock_timeout = '10s'`);
        const [account] = await tx
          .select({ lifecycleStatus: users.lifecycleStatus })
          .from(users)
          .where(eq(users.id, key.subjectId))
          .limit(1)
          .for("share");
        if (!account || account.lifecycleStatus === "deleted")
          return { skipped: true as const, unlocked: [] as UnlockedBadge[] };
        await reconcileGrowthForUser(key.subjectId);
        const unlocked = await evaluateBadgesForUser(key.subjectId, { allowDowngrade: true });
        return { skipped: false as const, unlocked };
      });
      if (outcome.skipped) {
        newlyUnlocked = [];
      } else {
        newlyUnlocked = outcome.unlocked;
      }
    } else {
      const cleanup = await cleanupUnreferencedMedia([key.subjectId]);
      if (cleanup.deleted.includes(key.subjectId)) {
        // The deletion transaction removes the queue row with the asset, and it
        // commits atomically, so there is nothing left to release here.
        return { pending: false, newlyUnlocked: [] };
      }
      if (cleanup.pending.length || cleanup.referenced.length) {
        // A referenced asset must be rechecked once its content is gone; a
        // pending asset may still be uploading or waiting out a transient lock.
        // Keep the durable job without turning the expected deferral into a
        // frequent error/monitoring event.
        const [released] = await db.update(contentReconciliationJobs).set({
          claimToken: null, claimUntil: null, nextAttemptAt: sql`now() + interval '1 day'`, updatedAt: sql`now()`,
        }).where(and(matching, eq(contentReconciliationJobs.claimToken, claimToken), eq(contentReconciliationJobs.revision, claim.revision)))
          .returning({ subjectId: contentReconciliationJobs.subjectId });
        if (!released) await db.update(contentReconciliationJobs).set({ claimToken: null, claimUntil: null, updatedAt: sql`now()` })
          .where(and(matching, eq(contentReconciliationJobs.claimToken, claimToken)));
        return { pending: true, newlyUnlocked: [] };
      }
    }
    const [removed] = await db.delete(contentReconciliationJobs).where(and(
      matching, eq(contentReconciliationJobs.claimToken, claimToken), eq(contentReconciliationJobs.revision, claim.revision),
    )).returning({ subjectId: contentReconciliationJobs.subjectId });
    if (removed) return { pending: false, newlyUnlocked };
    // Another mutation arrived while this job was running. It must get a new pass.
    await db.update(contentReconciliationJobs).set({ claimToken: null, claimUntil: null, updatedAt: sql`now()` })
      .where(and(matching, eq(contentReconciliationJobs.claimToken, claimToken)));
    return { pending: true, newlyUnlocked };
  } catch (error) {
    // Do not delay a newer revision that arrived while this attempt was running.
    const [released] = await db.update(contentReconciliationJobs).set({
      claimToken: null, claimUntil: null, nextAttemptAt: sql`now() + interval '30 seconds'`, updatedAt: sql`now()`,
    }).where(and(matching, eq(contentReconciliationJobs.claimToken, claimToken), eq(contentReconciliationJobs.revision, claim.revision)))
      .returning({ subjectId: contentReconciliationJobs.subjectId });
    if (!released) await db.update(contentReconciliationJobs).set({ claimToken: null, claimUntil: null, updatedAt: sql`now()` })
      .where(and(matching, eq(contentReconciliationJobs.claimToken, claimToken)));
    await captureProductionEvent({ category: "cron", event: "content_reconciliation.failed", result: "failure", error, metadata: { kind: key.kind } });
    return { pending: true, newlyUnlocked: [] };
  }
}

/** Called by an authenticated scheduler; work is bounded to fit its timeout. */
export async function processDueContentReconciliations() {
  const startedAt = Date.now();
  const db = getDatabase();
  const due = await db.select({ kind: contentReconciliationJobs.kind, subjectId: contentReconciliationJobs.subjectId })
    .from(contentReconciliationJobs)
    .where(and(lte(contentReconciliationJobs.nextAttemptAt, sql`now()`),
      or(isNull(contentReconciliationJobs.claimUntil), lte(contentReconciliationJobs.claimUntil, sql`now()`))))
    .orderBy(asc(contentReconciliationJobs.nextAttemptAt), asc(contentReconciliationJobs.createdAt)).limit(100);
  let completed = 0;
  let pending = 0;
  for (const key of due) {
    if (Date.now() - startedAt > 35_000) break;
    const result = await processContentReconciliation(key);
    if (result.pending) pending += 1;
    else completed += 1;
  }
  return { checked: completed + pending, completed, pending };
}
