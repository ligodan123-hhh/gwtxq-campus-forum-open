import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { readIdentityOverview } from "@/lib/server/identity";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return readIdentityOverview(viewer.user.id);
  });
}
