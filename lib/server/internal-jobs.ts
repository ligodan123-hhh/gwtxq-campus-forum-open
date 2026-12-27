import { timingSafeEqual } from "node:crypto";

import { eq, sql } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import { backgroundJobRuns } from "@/lib/server/db/schema";
import { captureProductionEvent } from "@/lib/server/monitoring";

export function authorizeInternalJob(request: Request, dedicatedSecret?: string) {
  const expected = Buffer.from(
    dedicatedSecret ?? process.env.CRON_SECRET ?? process.env.MIGRATION_SECRET ?? "",
  );
  const actual = Buffer.from(
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "",
  );
  if (expected.length < 32 || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new ApiError(403, "forbidden", "内部任务密钥不正确。");
  }
}

export async function runTrackedJob<T extends Record<string, string | number | boolean | null>>(input: {
  jobKey: string;
  runKey: string;
  operation: () => Promise<T>;
}) {
  const db = getDatabase();
  const [existing] = await db
    .select()
    .from(backgroundJobRuns)
    .where(eq(backgroundJobRuns.runKey, input.runKey))
    .limit(1);
  if (existing?.status === "succeeded") return { replayed: true, metrics: existing.metrics };
  return db.transaction(async (lockTx) => {
    await lockTx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`job:${input.jobKey}`}))`,
    );
    const [rechecked] = await db.select().from(backgroundJobRuns).where(eq(backgroundJobRuns.runKey, input.runKey)).limit(1);
    if (rechecked?.status === "succeeded") return { replayed: true, metrics: rechecked.metrics };
    await db
      .insert(backgroundJobRuns)
      .values({ jobKey: input.jobKey, runKey: input.runKey })
      .onConflictDoUpdate({ target: backgroundJobRuns.runKey, set: { status: "running", errorCategory: null, finishedAt: null } });
    try {
      const metrics = await input.operation();
      await db.update(backgroundJobRuns).set({ status: "succeeded", metrics, finishedAt: new Date() }).where(eq(backgroundJobRuns.runKey, input.runKey));
      await captureProductionEvent({ category: "cron", event: `${input.jobKey}.succeeded`, result: "success", metadata: metrics });
      return { replayed: false, metrics };
    } catch (error) {
      await db.update(backgroundJobRuns).set({ status: "failed", errorCategory: "job_failed", finishedAt: new Date() }).where(eq(backgroundJobRuns.runKey, input.runKey));
      await captureProductionEvent({ category: "cron", event: `${input.jobKey}.failed`, result: "failure", error, metadata: { runKey: input.runKey } });
      throw error;
    }
  });
}
