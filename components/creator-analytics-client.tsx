"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, Eye, MousePointerClick, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { CreatorAnalyticsViewModel } from "@/lib/creator-analytics";
import { cn } from "@/lib/utils";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { isFeaturePublic } from "@/lib/platform-features";

const metricLabels = {
  impressions: "曝光",
  opens: "打开",
  comments: "评论",
  likes: "点赞",
  saves: "收藏",
} as const;

const auditStatusLabels: Record<string, string> = {
  pending: "审核中",
  approved: "已通过",
  rejected: "未通过审核",
  hidden: "展示受限",
};

export function CreatorAnalyticsClient({ databaseEnabled }: { databaseEnabled: boolean }) {
  const bootstrap = useAppBootstrap();
  const premiumPublic = isFeaturePublic(
    bootstrap.data?.features,
    "personalPremium",
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["me", "creator-analytics"],
    queryFn: () => apiRequest<CreatorAnalyticsViewModel>("/api/me/analytics"),
    enabled: databaseEnabled,
  });
  const selected = useMemo(
    () => (query.data?.items ?? []).filter((item) => selectedIds.includes(item.postId)),
    [query.data?.items, selectedIds],
  );

  async function exportCsv() {
    try {
      const result = await apiRequest<{ filename: string; csv: string }>("/api/me/analytics?format=csv");
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice("报表已生成并开始下载。");
    } catch (error) {
      setNotice(error instanceof ApiClientError ? error.message : "报表导出失败。");
    }
  }

  return (
    <main className="min-h-dvh bg-background pb-24">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/92 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[760px] items-center gap-3">
          <Button asChild variant="ghost" size="icon" className="size-11 rounded-full"><Link href="/creator-center" aria-label="返回创作中心"><ArrowLeft className="size-5" /></Link></Button>
          <div className="min-w-0 flex-1"><h1 className="font-black">创作数据</h1><p className="text-xs text-muted-foreground">只展示真实记录，不估算或补造数据</p></div>
          <Button type="button" variant="outline" className="min-h-11 rounded-[13px]" disabled={!query.data?.canExport} onClick={() => void exportCsv()}><Download className="size-4" />导出</Button>
        </div>
      </header>
      <div className="mx-auto grid max-w-[760px] gap-4 px-4 pt-4">
        {!databaseEnabled ? <section className="theme-card rounded-[20px] p-5 text-sm leading-6 text-muted-foreground">创作数据正在准备中；正式开放后只展示内容真实产生的曝光与互动。</section> : null}
        {query.isLoading ? <div className="h-40 animate-pulse rounded-[20px] bg-secondary" /> : null}
        {query.isError ? <section className="rounded-[18px] bg-destructive/10 p-4 text-sm text-destructive">数据加载失败，请稍后重试。</section> : null}
        {query.data ? (
          <>
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {Object.entries(metricLabels).map(([key, label]) => (
                <article key={key} className="theme-card rounded-[17px] p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-black tabular-nums">{query.data.totals[key as keyof typeof metricLabels]}</p></article>
              ))}
            </section>
            <section className="theme-card rounded-[20px] p-4">
              <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold">内容表现</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">所有账号都可查看核心指标；可用的对比与导出能力以当前账号状态为准。</p></div>{premiumPublic ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-black uppercase text-primary">{query.data.membershipTier}</span> : null}</div>
              {premiumPublic && !query.data.canCompare ? <Button asChild variant="outline" className="mt-3 min-h-11 w-full rounded-[13px]"><Link href="/me/premium"><Sparkles className="size-4" />查看 Plus 对比权益</Link></Button> : null}
              <div className="mt-4 grid gap-2">
                {query.data.items.map((item) => {
                  const checked = selectedIds.includes(item.postId);
                  return (
                    <article key={item.postId} className={cn("rounded-[15px] border p-3", checked ? "border-primary bg-primary/5" : "border-border/70") }>
                      <div className="flex items-start gap-3">
                        {query.data.canCompare ? <input type="checkbox" className="mt-1 size-4 accent-primary" aria-label={`选择对比${item.title}`} checked={checked} onChange={() => setSelectedIds((current) => checked ? current.filter((id) => id !== item.postId) : current.length < 5 ? [...current, item.postId] : current)} /> : null}
                        <div className="min-w-0 flex-1"><Link href={`/posts/${item.postId}`} className="line-clamp-2 text-sm font-bold hover:text-primary">{item.title}</Link><p className="mt-1 text-[11px] text-muted-foreground">{item.publishedAt ? new Date(item.publishedAt).toLocaleDateString("zh-CN") : "尚未发布"} · {auditStatusLabels[item.auditStatus] ?? "状态待确认"}</p></div>
                        <div className="shrink-0 text-right text-xs"><p><Eye className="mr-1 inline size-3.5" />{item.impressions}</p><p className="mt-1 text-muted-foreground"><MousePointerClick className="mr-1 inline size-3.5" />{item.opens}</p></div>
                      </div>
                      <div className="mt-3 grid grid-cols-5 gap-1 text-center text-[10px] text-muted-foreground">{Object.entries(metricLabels).map(([key, label]) => <span key={key}><b className="block text-xs text-foreground">{item[key as keyof typeof metricLabels]}</b>{label}</span>)}</div>
                    </article>
                  );
                })}
                {!query.data.items.length ? <p className="py-8 text-center text-sm text-muted-foreground">发布内容后，这里会显示真实指标。</p> : null}
              </div>
            </section>
            {query.data.canCompare && selected.length > 1 ? (
              <section className="theme-card rounded-[20px] p-4"><h2 className="font-bold">对比结果</h2><div className="mt-3 overflow-x-auto"><table className="table-modern w-full min-w-[580px] text-left text-xs"><thead><tr className="text-muted-foreground"><th className="py-2">内容</th>{Object.values(metricLabels).map((label) => <th key={label} className="px-2 py-2 text-right">{label}</th>)}</tr></thead><tbody>{selected.map((item) => <tr key={item.postId} className="border-t border-border/60"><td className="max-w-[220px] truncate py-3 font-semibold">{item.title}</td>{Object.keys(metricLabels).map((key) => <td key={key} className="px-2 py-3 text-right tabular-nums">{item[key as keyof typeof metricLabels]}</td>)}</tr>)}</tbody></table></div></section>
            ) : null}
          </>
        ) : null}
        {notice ? <p role="status" className="rounded-[13px] bg-primary/10 px-3 py-2 text-sm text-primary">{notice}</p> : null}
      </div>
    </main>
  );
}
