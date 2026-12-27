import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { listViewerCollection } from "@/lib/server/data/posts";

export async function GET() {
  return withApi(async () => listViewerCollection((await requireCampusMember()).user.id, "liked"));
}
