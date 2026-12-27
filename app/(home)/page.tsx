import type { Metadata } from "next";

import { HomePageClient } from "@/components/home-page-client";
import { publicPageMetadata } from "@/lib/public-metadata";
import { fromServerFeedItem } from "@/lib/community/server-feed-normalizer";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { getSessionViewer } from "@/lib/server/auth/session";
import { listFeed } from "@/lib/server/data/posts";
import { listCampusNow } from "@/lib/server/campus-now";
import { homeEditorialContent } from "@/lib/server/home-editorial";
import { feedRequestSelection, parseHomeFeedSelection } from "@/lib/community/home-feed-query";
import { isRecommendationV2Enabled } from "@/lib/server/feature-flags";
import type { CampusNowItem } from "@/lib/campus-now";
import type {
  ContentFeedPage,
  ContentViewModel,
  ServerFeedItem,
} from "@/lib/community/types";

export const metadata: Metadata = publicPageMetadata({
  title: "校园同学圈",
  description: "面向广外同学的非官方校园社区，分享校园生活、交流经验、寻找同伴。",
  path: "/",
});

export default async function HomePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
  const selection = parseHomeFeedSelection(first(params.feed), first(params.type));
  const request = feedRequestSelection(selection);
  const mode = request.mode === "recommended" && !isRecommendationV2Enabled() ? "latest" : request.mode;
  let initialFeedPage: ContentFeedPage | undefined;
  let initialCampusNow: CampusNowItem[] | undefined;
  let initialFeatured: ContentViewModel | undefined;
  if (isDatabaseConfigured()) {
    const viewer = await getSessionViewer();
    if (viewer) {
      const [page, campusNow, editorial] = await Promise.all([
        listFeed({
          viewerId: viewer.user.id,
          mode,
          type: request.type,
          limit: 16,
        }),
        listCampusNow({ viewerId: viewer.user.id, limit: 8 }),
        homeEditorialContent(viewer.user.id, request.mode === "recommended" ? "recommended" : "latest"),
      ]);
      initialFeedPage = {
        ...page,
        // 精选卡已经在顶部展示这条内容了，列表里再出现一次会像重复发帖。
        items: (JSON.parse(JSON.stringify(page.items)) as ServerFeedItem[])
          .map(fromServerFeedItem)
          .filter((item) => !editorial || item.contentId !== editorial.contentId),
      };
      initialCampusNow = JSON.parse(JSON.stringify(campusNow)) as CampusNowItem[];
      initialFeatured = editorial ?? undefined;
    }
  }
  return (
    <HomePageClient
      initialFeedPage={initialFeedPage}
      initialFeedSelection={selection}
      initialCampusNow={initialCampusNow}
      initialFeatured={initialFeatured}
    />
  );
}
