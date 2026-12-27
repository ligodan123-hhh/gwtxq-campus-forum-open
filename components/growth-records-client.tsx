"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, History, LoaderCircle, ShieldCheck, TrendingUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import type {
  GrowthEventViewModel,
  GrowthSummaryViewModel,
} from "@/lib/identity-recognition";
import { getCurrentUserId } from "@/lib/mock-data";
import { readMockGrowth } from "@/lib/mock-growth";
import { formatRelativeTime } from "@/lib/utils";
import { useMockStore } from "@/hooks/use-mock-store";

type GrowthResponse = {
  summary: GrowthSummaryViewModel;
  events: GrowthEventViewModel[];
};

export function GrowthRecordsClient({ databaseMode }: { databaseMode: boolean }) {
  const mock = useMockStore();
  const query = useQuery({
    queryKey: ["me", "growth"],
    queryFn: () => apiRequest<GrowthResponse>("/api/me/growth"),
    enabled: databaseMode,
  });
  const data = databaseMode
    ? query.data
    : readMockGrowth(mock.state, getCurrentUserId());
  if (databaseMode && query.isLoading)
    return <div className="flex min-h-dvh items-center justify-center"><LoaderCircle className="size-6 animate-spin text-primary" /></div>;
  if (!data)
    return <div className="p-6 text-center text-sm text-muted-foreground">暂时无法读取成长记录。</div>;

  const { summary, events } = data;
  const progress = summary.nextThreshold
    ? Math.min(100, Math.round(((summary.nextThreshold - summary.remaining) / summary.nextThreshold) * 100))
    : 100;
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[560px] px-4 pb-28 pt-3">
      <header className="flex min-h-14 items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="rounded-[12px]"><Link href="/me/badges" aria-label="返回身份与成就"><ArrowLeft className="size-5" /></Link></Button>
        <div><h1 className="text-lg font-semibold">成长记录</h1><p className="text-xs text-muted-foreground">分数与明细仅你和治理人员可见</p></div>
      </header>

      <section className="mt-4 overflow-hidden rounded-[22px] bg-[linear-gradient(135deg,hsl(var(--primary)/.14),hsl(var(--card)),hsl(var(--secondary)/.75))] p-5 shadow-[var(--card-shadow)]">
        <div className="flex items-start justify-between gap-4">
          <span className="grid size-12 place-items-center rounded-[16px] bg-card text-primary shadow-sm"><TrendingUp className="size-5" /></span>
          <span className="rounded-full bg-card/80 px-3 py-1 text-xs font-semibold text-primary">不可购买 · 不可消费</span>
        </div>
        <p className="mt-5 text-xs font-semibold text-muted-foreground">当前成长阶段</p>
        <div className="mt-1 flex items-end justify-between gap-3"><h2 className="text-3xl font-black">{summary.stage}</h2><strong className="text-lg tabular-nums text-primary">{summary.score}</strong></div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-background/75"><div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} /></div>
        <p className="mt-2 text-xs text-muted-foreground">{summary.nextStage ? `距离“${summary.nextStage}”还差 ${summary.remaining} 成长值` : "已到达当前最高成长阶段"}</p>
      </section>

      <section className="mt-6 grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-[16px] bg-secondary/45 p-3"><ShieldCheck className="size-4 text-primary" /><strong className="mt-2 block">可信来源</strong><p className="mt-1 leading-5 text-muted-foreground">只统计资料、认证、有效内容、圈子贡献和双方确认协作。</p></div>
        <div className="rounded-[16px] bg-secondary/45 p-3"><CheckCircle2 className="size-4 text-primary" /><strong className="mt-2 block">可重新校准</strong><p className="mt-1 leading-5 text-muted-foreground">来源被删除、撤销或判定无效后会自动重算。</p></div>
      </section>

      <section className="mt-7">
        <div className="flex items-center gap-2"><History className="size-4 text-primary" /><h2 className="font-black">成长流水</h2></div>
        <div className="mt-3 overflow-hidden rounded-[19px] border border-border/55 bg-card">
          {events.length ? events.map((event, index) => (
            <div key={event.id} className={`flex gap-3 px-4 py-3.5 ${index ? "border-t border-border/55" : ""}`}>
              <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-[11px] text-xs font-black ${event.revokedAt ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>{event.revokedAt ? "—" : `+${event.points}`}</span>
              <span className="min-w-0 flex-1"><strong className="block text-sm">{event.description}</strong><span className="mt-1 block text-xs text-muted-foreground">{event.revokedAt ? `未计入：${event.revokedReason || "来源已失效"}` : formatRelativeTime(event.occurredAt)}</span></span>
            </div>
          )) : <p className="p-5 text-sm leading-6 text-muted-foreground">完成资料、身份认证或一次真实校园协作后，成长记录会出现在这里。</p>}
        </div>
      </section>
    </main>
  );
}
