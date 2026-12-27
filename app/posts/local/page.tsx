import type { Metadata } from "next";
import { Suspense } from "react";

import { LocalPostRouteClient } from "@/components/local-post-route-client";
import { PageSkeleton } from "@/components/page-skeleton";

export const metadata: Metadata = {
  title: "本地帖子详情 - 校园同学圈",
};

export default function LocalPostPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LocalPostRouteClient />
    </Suspense>
  );
}
