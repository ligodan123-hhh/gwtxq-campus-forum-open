"use client";

import { useSearchParams } from "next/navigation";

import { LocalPostDetailClient } from "@/components/local-post-detail-client";
import { MobileShell } from "@/components/mobile-shell";
import { Card, CardContent } from "@/components/ui/card";

export function LocalPostRouteClient() {
  const searchParams = useSearchParams();
  const postId = searchParams.get("postId") ?? "";

  return (
    <MobileShell
      sidebar={
        <Card className="theme-card rounded-[18px]">
          <CardContent className="space-y-2 p-4 text-sm leading-6 text-muted-foreground">
            <h2 className="font-semibold text-foreground">本地内容说明</h2>
            <p>内容和互动只保存在当前浏览器，不会写入真实数据库。</p>
          </CardContent>
        </Card>
      }
    >
      <LocalPostDetailClient postId={postId} />
    </MobileShell>
  );
}
