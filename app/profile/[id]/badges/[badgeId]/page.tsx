import { PublicBadgeWallRouteClient } from "@/components/public-badge-wall-route-client";
import { ServerPublicBadgeWallClient } from "@/components/server-badge-wall-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default async function PublicBadgeDetailPage({
  params,
}: {
  params: Promise<{ id: string; badgeId: string }>;
}) {
  const { id, badgeId } = await params;
  return isDatabaseConfigured() ? (
    <ServerPublicBadgeWallClient userId={id} badgeId={badgeId} />
  ) : (
    <PublicBadgeWallRouteClient userId={id} badgeId={badgeId} />
  );
}
