import { MyBadgeWallRouteClient } from "@/components/my-badge-wall-route-client";
import { ServerBadgeWallClient } from "@/components/server-badge-wall-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default function MyBadgesPage() {
  return isDatabaseConfigured() ? <ServerBadgeWallClient /> : <MyBadgeWallRouteClient />;
}
