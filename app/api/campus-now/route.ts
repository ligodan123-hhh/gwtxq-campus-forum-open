import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { listCampusNow } from "@/lib/server/campus-now";

export async function GET() {
  return withApi(async (timing) => {
    const viewer = await timing.measure("auth", requireViewer);
    const items = await timing.measure("campus-now", () =>
      listCampusNow({ viewerId: viewer.user.id }),
    );
    return { items };
  });
}
