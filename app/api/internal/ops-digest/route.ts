import { withApi } from "@/lib/server/api-response";
import { authorizeInternalJob, runTrackedJob } from "@/lib/server/internal-jobs";
import { runOpsDigest } from "@/lib/server/ops-digest";

export const dynamic = "force-dynamic";

async function run(request: Request) {
  return withApi(async () => {
    authorizeInternalJob(request, process.env.OPS_DIGEST_CRON_SECRET ?? process.env.CRON_SECRET);
    const requestedRunKey = request.headers.get("x-job-run-id")?.trim();
    const dayBucket = new Date().toISOString().slice(0, 10);
    return runTrackedJob({
      jobKey: "ops-digest",
      runKey:
        requestedRunKey && requestedRunKey.length <= 120
          ? `ops-digest:${requestedRunKey}`
          : `ops-digest:${dayBucket}`,
      operation: async () => {
        const digest = await runOpsDigest();
        return {
          status: digest.status,
          reason: digest.reason,
          provider: digest.provider,
          pending: digest.pending,
          reports: digest.reports,
          appeals: digest.appeals,
          verifications: digest.verifications,
          deletions: digest.deletions,
          reconciliation: digest.reconciliation,
          reportsLastDay: digest.reportsLastDay,
        };
      },
    });
  });
}

export const GET = run;
export const POST = run;