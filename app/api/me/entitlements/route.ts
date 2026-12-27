import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { readEntitlements } from "@/lib/server/entitlements";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return readEntitlements(viewer.user.id, true);
  });
}
