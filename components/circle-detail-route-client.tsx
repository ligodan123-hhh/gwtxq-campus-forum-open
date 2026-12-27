import {
  ServerCircleDetailClient,
  ServerFeatureCircleClient,
} from "@/components/server-circles-client";
import { FEATURE_CIRCLE_DEFINITIONS } from "@/lib/circle-hub";

export function CircleDetailRouteClient({
  slug,
  returnHref,
  manage,
}: {
  slug: string;
  returnHref?: string | null;
  manage: boolean;
}) {
  if (FEATURE_CIRCLE_DEFINITIONS.some((item) => item.slug === slug)) {
    return <ServerFeatureCircleClient slug={slug} returnHref={returnHref} />;
  }
  return (
    <ServerCircleDetailClient
      slug={slug}
      returnHref={returnHref}
      manage={manage}
    />
  );
}
