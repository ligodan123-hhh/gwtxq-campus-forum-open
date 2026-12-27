import type { Metadata } from "next";
import { Suspense } from "react";

import { MeRouteClient } from "@/components/me-route-client";
import { PageSkeleton } from "@/components/page-skeleton";
import { MobileShell } from "@/components/mobile-shell";

export const metadata: Metadata = {
  title: "我的 - 校园同学圈",
};

export default function MePage() {
  return (
    <MobileShell>
      <Suspense fallback={<PageSkeleton variant="profile" label="个人主页正在加载" />}>
        <MeRouteClient />
      </Suspense>
    </MobileShell>
  );
}
