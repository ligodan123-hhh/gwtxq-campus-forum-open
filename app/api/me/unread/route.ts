import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getServerUnreadSummary } from "@/lib/server/data/unread";

export async function GET() {
  return withApi(async (timing) => {
    const viewer = await timing.measure("auth", requireCampusMember);
    return timing.measure("unread", () =>
      getServerUnreadSummary(viewer.user.id),
    );
  });
}
