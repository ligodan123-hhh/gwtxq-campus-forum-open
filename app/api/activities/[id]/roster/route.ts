import { withApi } from "@/lib/server/api-response";
import { requireAnyVerifiedAccount } from "@/lib/server/auth/session";
import { listActivitySignups } from "@/lib/server/activities";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { getDatabase } from "@/lib/server/db/client";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireAnyVerifiedAccount();
    const isStaff = await requirePlatformCapability("report.read")
      .then(() => true)
      .catch(() => false);
    const rows = await listActivitySignups(getDatabase(), {
      activityId: id,
      actorUserId: viewer.user.id,
      isStaff,
    });
    return { items: rows };
  });
}