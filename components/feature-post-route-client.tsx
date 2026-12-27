"use client";

import { useSearchParams } from "next/navigation";

import { LocalPostDetailClient } from "@/components/local-post-detail-client";
import { MobileShell } from "@/components/mobile-shell";
import { Card, CardContent } from "@/components/ui/card";

export function FeaturePostRouteClient() {
  const searchParams = useSearchParams();
  const postId = searchParams.get("postId") ?? "";

  return (
    <MobileShell
      sidebar={
        <Card className="theme-card rounded-[18px]">
          <CardContent className="space-y-2 p-4 text-sm leading-6 text-muted-foreground">
            <h2 className="font-semibold text-foreground">功能圈安全提示</h2>
            <p>交易、跑腿和认领仅用于校内信息沟通，不提供付款担保或真实身份核验。</p>
          </CardContent>
        </Card>
      }
    >
      <LocalPostDetailClient postId={postId} />
    </MobileShell>
  );
}
