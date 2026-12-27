import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getPublicProfileForViewer } from "@/lib/server/public-profile";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const [{ id }, viewer] = await Promise.all([params, requireViewer()]);
    return getPublicProfileForViewer(id, viewer.user.id);
  });
}
