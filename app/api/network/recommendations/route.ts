import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getNetworkRecommendations } from "@/lib/server/network";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return getNetworkRecommendations(viewer.user.id);
  });
}
