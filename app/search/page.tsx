import { Suspense } from "react";
import type { Metadata } from "next";

import { PageSkeleton } from "@/components/page-skeleton";
import { SearchClient } from "@/components/search-client";

export const metadata: Metadata = {
  title: "搜索 - 校园同学圈",
};

export default function SearchPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="feed" label="搜索结果正在加载" />}>
      <SearchClient />
    </Suspense>
  );
}
