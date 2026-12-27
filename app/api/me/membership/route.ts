import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getMembershipForUser } from "@/lib/server/membership";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return getMembershipForUser(viewer.user.id);
  });
}
