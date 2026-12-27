"use client";

import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AdminSection } from "@/lib/management";
import { adminWorkItems, type AdminWorkCounts } from "@/lib/admin-work-queue";

export function AdminWorkQueue({ allowedSections, counts, loading, failed, refreshing, onRetry }: {
  allowedSections: AdminSection[];
  counts?: AdminWorkCounts;
  loading: boolean;
  failed: boolean;
  refreshing: boolean;
  onRetry: () => void;
}) {
  const items = adminWorkItems(allowedSections, failed ? undefined : counts);
  return <section className="mt-6 rounded-[18px] border border-primary/20 bg-card p-4 sm:p-5" aria-labelledby="admin-work-queue-title" data-testid="admin-work-queue" aria-busy={loading || refreshing}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 id="admin-work-queue-title" className="font-semibold">待办工作</h2><p className="mt-1 text-xs text-muted-foreground">先处理同学正在等待的事</p></div>
      <Button type="button" variant="ghost" className="min-h-11" disabled={refreshing} onClick={onRetry}><RefreshCw className="size-4" />{refreshing ? "正在更新" : "刷新待办"}</Button>
    </div>
    {failed ? <p role="alert" className="mt-3 text-sm text-destructive">待办数量读取失败，当前数量未知。可刷新重试，或直接进入队列查看。</p> : null}
    <div className="mt-4 grid gap-3 sm:grid-cols-3">
      {items.map(item => <Link key={item.section} href={`/admin?section=${item.section}`} prefetch={false} className="group flex min-h-24 min-w-0 items-center gap-3 rounded-[12px] border border-border px-4 py-3 transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <div className="min-w-0 flex-1"><span className="block text-sm font-semibold">{item.label}</span><span className="mt-1 block text-xs text-muted-foreground">{item.description}</span></div>
        <strong className="text-2xl tabular-nums text-primary">{loading || item.count === undefined ? "—" : item.count}</strong><ArrowRight className="size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
      </Link>)}
    </div>
  </section>;
}
