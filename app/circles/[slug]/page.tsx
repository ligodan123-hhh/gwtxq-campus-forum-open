import type { Metadata } from "next";

import { CircleDetailRouteClient } from "@/components/circle-detail-route-client";
import { FEATURE_CIRCLE_DEFINITIONS } from "@/lib/circle-hub";
import { circles, getCircleBySlug } from "@/lib/mock-data";
import { privatePageMetadata, publicPageMetadata } from "@/lib/public-metadata";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { getPublicCirclePageMetadata } from "@/lib/server/public-page-metadata";
import { sanitizeInternalHref } from "@/lib/navigation";

type CirclePageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string; manage?: string }>;
};

export function generateStaticParams() {
  return circles.map((circle) => ({ slug: circle.slug }));
}

export async function generateMetadata({ params }: CirclePageProps): Promise<Metadata> {
  const { slug } = await params;
  const circle = getCircleBySlug(slug);
  const featureCircle = FEATURE_CIRCLE_DEFINITIONS.find((item) => item.slug === slug);
  const path = `/circles/${encodeURIComponent(slug)}`;
  const localCircle = circle ?? featureCircle;
  if (localCircle) {
    return publicPageMetadata({
      title: `${localCircle.name} - 校园同学圈`,
      description: localCircle.description,
      path,
    });
  }
  if (isDatabaseConfigured()) {
    const record = await getPublicCirclePageMetadata(slug);
    if (record) {
      return publicPageMetadata({
        title: `${record.title} - 校园同学圈`,
        description: record.description,
        path,
        image: record.image,
      });
    }
  }
  return privatePageMetadata("圈子暂不可公开访问 - 校园同学圈");
}

export default async function CircleDetailPage({ params, searchParams }: CirclePageProps) {
  const { slug } = await params;
  const query = await searchParams;
  const returnHref = sanitizeInternalHref(query.from);
  return (
    <CircleDetailRouteClient
      slug={slug}
      returnHref={returnHref}
      manage={query.manage === "1"}
    />
  );
}
