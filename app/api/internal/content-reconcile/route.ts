import { withApi } from "@/lib/server/api-response";
import { processDueContentReconciliations } from "@/lib/server/content-reconciliation";
import { authorizeInternalJob } from "@/lib/server/internal-jobs";

export async function POST(request: Request) {
  return withApi(async () => {
    authorizeInternalJob(request);
    return processDueContentReconciliations();
  });
}
