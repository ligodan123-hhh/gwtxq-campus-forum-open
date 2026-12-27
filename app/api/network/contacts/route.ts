import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getNetworkContacts } from "@/lib/server/network";

export async function GET() {
  return withApi(async (timing) => {
    const viewer = await timing.measure("auth", requireCampusMember);
    return timing.measure("contacts", () =>
      getNetworkContacts(viewer.user.id),
    );
  });
}
