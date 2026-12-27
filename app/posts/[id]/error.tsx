"use client";

import { RouteErrorView } from "@/components/route-error-view";

export default function PostError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <RouteErrorView retry={retry} title="这条内容暂时没有加载成功" description="内容可能刚被删除，也可能是网络短暂波动。重新加载后仍不可用时，可以先返回首页。" />;
}
