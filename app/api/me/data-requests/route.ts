import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getAccountDataRequestStatus } from "@/lib/server/account-data-requests";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return getAccountDataRequestStatus(viewer.user.id);
  });
}
