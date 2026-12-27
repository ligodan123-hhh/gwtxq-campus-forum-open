import type { Metadata } from "next";
import { Suspense } from "react";

import { MobileShell } from "@/components/mobile-shell";
import { NetworkPageClient } from "@/components/network-page-client";
import { PageSkeleton } from "@/components/page-skeleton";
import { privatePageMetadata } from "@/lib/public-metadata";

export const metadata: Metadata = privatePageMetadata("人脉 - 校园同学圈");

export default function NetworkPage() {
  return (
    <MobileShell>
      <Suspense fallback={<PageSkeleton variant="messages" label="联系人正在加载" />}>
        <NetworkPageClient />
      </Suspense>
    </MobileShell>
  );
}
