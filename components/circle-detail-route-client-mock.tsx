import { CircleDetailClient } from "@/components/circle-detail-client";
import {
  getCircleBySlug,
  getPostsByCircle,
  postToFeedItem,
} from "@/lib/mock-data";

export function CircleDetailRouteClient({
  slug,
  returnHref,
}: {
  slug: string;
  returnHref?: string | null;
  manage: boolean;
}) {
  const circle = getCircleBySlug(slug) ?? null;
  const initialItems = circle
    ? getPostsByCircle(circle.slug).map((post) => postToFeedItem(post))
    : [];
  return (
    <CircleDetailClient
      slug={slug}
      initialCircle={circle}
      initialItems={initialItems}
      returnHref={returnHref}
    />
  );
}
