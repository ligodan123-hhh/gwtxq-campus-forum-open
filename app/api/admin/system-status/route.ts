import { withApi } from "@/lib/server/api-response";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { getSystemHealth } from "@/lib/server/system-health";
import { getRateLimitObservability } from "@/lib/server/rate-limit";
import { isRegistrationOpen } from "@/lib/runtime-config";
import { getAdminOperationalSnapshot } from "@/lib/server/admin-operational-snapshot";
import { getSiteMonitorStatus } from "@/lib/server/site-monitor-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("platform.admin");
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    const [health, rateLimits, operations, monitor] = await Promise.all([
      getSystemHealth(),
      getRateLimitObservability(),
      getAdminOperationalSnapshot({ refresh }),
      getSiteMonitorStatus(),
    ]);
    return {
      ...health,
      registrationOpen: isRegistrationOpen(),
      rateLimits,
      operations,
      monitor,
    };
  });
}
