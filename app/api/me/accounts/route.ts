import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { listAccountActorsForUser } from "@/lib/server/community-accounts";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    return listAccountActorsForUser(viewer.user.id);
  });
}
