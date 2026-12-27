import type { Metadata } from "next";
import { Suspense } from "react";

import { CreatorCenterClient } from "@/components/creator-center-client";
import { PageSkeleton } from "@/components/page-skeleton";
import { ServerContentManagementClient } from "@/components/server-content-management-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export const metadata: Metadata = {
  title: "内容管理 - 校园同学圈",
};

export default function CreatorCenterPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="form" label="创作中心正在加载" />}>
      {isDatabaseConfigured() ? <ServerContentManagementClient /> : <CreatorCenterClient />}
    </Suspense>
  );
}
