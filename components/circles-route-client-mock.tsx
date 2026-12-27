import { CirclesClient } from "@/components/circles-client";
import { circles, currentUserProfile } from "@/lib/mock-data";

export function CirclesRouteClient() {
  return (
    <CirclesClient
      circles={circles}
      initialJoinedSlugs={currentUserProfile.joinedCircleSlugs}
    />
  );
}
