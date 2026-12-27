import { MyBadgeWallRouteClient } from "@/components/my-badge-wall-route-client";
import { ServerBadgeWallClient } from "@/components/server-badge-wall-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default async function MyBadgeDetailPage({
  params,
}: {
  params: Promise<{ badgeId: string }>;
}) {
  const { badgeId } = await params;
  return isDatabaseConfigured() ? (
    <ServerBadgeWallClient mode="detail" badgeId={badgeId} />
  ) : (
    <MyBadgeWallRouteClient mode="detail" badgeId={badgeId} />
  );
}
