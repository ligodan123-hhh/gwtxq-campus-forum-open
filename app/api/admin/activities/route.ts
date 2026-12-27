import { withApi } from "@/lib/server/api-response";
import { listPendingActivities } from "@/lib/server/activities";
import { getDatabase } from "@/lib/server/db/client";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("report.read");
    const search = new URL(request.url).searchParams;
    const limit = Number(search.get("limit") ?? 30);
    const items = await listPendingActivities(getDatabase(), {
      limit: Number.isFinite(limit) ? limit : 30,
    });
    return { items, total: items.length };
  });
}