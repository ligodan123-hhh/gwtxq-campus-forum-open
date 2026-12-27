import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { FeaturePostRouteClient } from "@/components/feature-post-route-client";
import { MobileShell } from "@/components/mobile-shell";
import { PageSkeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export const metadata: Metadata = {
  title: "功能圈详情 - 校园同学圈",
};

type Props = {
  searchParams: Promise<{ postId?: string }>;
};

export default async function FeaturePostPage({ searchParams }: Props) {
  const { postId = "" } = await searchParams;
  if (isDatabaseConfigured()) {
    if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(postId)) {
      redirect(`/posts/${postId}`);
    }
    return (
      <MobileShell>
        <Card className="theme-card mx-4 mt-6 rounded-[20px]">
          <CardContent className="p-6 text-center">
            <h1 className="text-lg font-bold">这条内容暂时无法打开</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              内容可能已被删除、停止展示，或当前账号没有查看权限。
            </p>
            <Button asChild className="mt-4 rounded-[12px]">
              <Link href="/circles?tab=features">返回功能圈</Link>
            </Button>
          </CardContent>
        </Card>
      </MobileShell>
    );
  }
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FeaturePostRouteClient />
    </Suspense>
  );
}
