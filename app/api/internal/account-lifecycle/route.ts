import { withApi } from "@/lib/server/api-response";
import {
  expireDataExports,
  processDueAccountDeletions,
} from "@/lib/server/account-data-requests";
import { expireStaleActivities } from "@/lib/server/activities";
import { pruneExpiredAuthRows } from "@/lib/server/auth/session-maintenance";
import { getDatabase } from "@/lib/server/db/client";
import { authorizeInternalJob, runTrackedJob } from "@/lib/server/internal-jobs";

export const dynamic = "force-dynamic";

async function run(request: Request) {
  return withApi(async () => {
    authorizeInternalJob(request, process.env.ACCOUNT_LIFECYCLE_CRON_SECRET ?? process.env.CRON_SECRET);
    const requestedRunKey = request.headers.get("x-job-run-id")?.trim();
    const minuteBucket = new Date().toISOString().slice(0, 16);
    return runTrackedJob({
      jobKey: "account-lifecycle",
      runKey: requestedRunKey && requestedRunKey.length <= 120 ? `account-lifecycle:${requestedRunKey}` : `account-lifecycle:${minuteBucket}`,
      operation: async () => {
        const [deletion, exports] = await Promise.all([
          processDueAccountDeletions(),
          expireDataExports(),
        ]);
        const activitiesArchived = await expireStaleActivities(getDatabase());
        const pruned = await pruneExpiredAuthRows();
        return {
          deletionScanned: deletion.scanned,
          deletionCompleted: deletion.completed,
          deletionHeld: deletion.held,
          exportsExpired: exports.expired,
          activitiesArchived,
          sessionsPruned: pruned.sessions,
          staffSessionsPruned: pruned.staffSessions,
          rateLimitBucketsPruned: pruned.rateLimitBuckets,
        };
      },
    });
  });
}

export const GET = run;
export const POST = run;
