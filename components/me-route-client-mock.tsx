import { MeClient } from "@/components/me-client";
import {
  buddyPosts,
  circles,
  currentUserProfile,
  getPostsByAuthor,
  marketItems,
} from "@/lib/mock-data";

export function MeRouteClient() {
  const joinedCircles = circles.filter((circle) =>
    currentUserProfile.joinedCircleSlugs.includes(circle.slug),
  );
  return (
    <MeClient
      initialProfile={currentUserProfile}
      joinedCircles={joinedCircles}
      authorPosts={getPostsByAuthor(currentUserProfile.id)}
      buddyItems={buddyPosts.filter(
        (item) => item.authorId === currentUserProfile.id,
      )}
      marketItems={marketItems.filter(
        (item) => item.sellerId === currentUserProfile.id,
      )}
    />
  );
}
