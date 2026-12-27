import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { readGrowth } from "@/lib/server/growth";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return readGrowth(viewer.user.id, true);
  });
}
