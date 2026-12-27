import { PublicBadgeWallRouteClient } from "@/components/public-badge-wall-route-client";
import { ServerPublicBadgeWallClient } from "@/components/server-badge-wall-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default async function PublicBadgeBookPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return isDatabaseConfigured() ? (
    <ServerPublicBadgeWallClient userId={id} />
  ) : (
    <PublicBadgeWallRouteClient userId={id} />
  );
}
