"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BarChart3, CheckCircle2, Megaphone, PauseCircle, WalletCards } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomSelect } from "@/components/ui/select";
import { apiRequest } from "@/lib/api-client";
import type {
  PromotionCampaignViewModel,
  PromotionCreditBalance,
} from "@/lib/promotion";
import { cn } from "@/lib/utils";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { isFeaturePublic } from "@/lib/platform-features";

type ManagedPostPage = {
  items: Array<{
    id: string;
    title: string;
    body: string;
    auditStatus: string;
    publicationState: string;
  }>;
};

const statusLabels: Record<string, string> = {
  draft: "草稿",
  pending_review: "待审核",
  approved: "已批准",
  active: "投放中",
  paused: "已暂停",
  completed: "已完成",
  rejected: "未通过",
  cancelled: "已取消",
};

export function PromotionCenterClient({
  databaseEnabled,
  promotionEnabled,
}: {
  databaseEnabled: boolean;
  promotionEnabled: boolean;
}) {
  const queryClient = useQueryClient();
  const bootstrap = useAppBootstrap();
  const premiumPublic = isFeaturePublic(
    bootstrap.data?.features,
    "personalPremium",
  );
  const [postId, setPostId] = useState("");
  const [size, setSize] = useState<"500" | "2000" | "10000">("500");
  const [campus, setCampus] = useState("");
  const [topics, setTopics] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const promotions = useQuery({
    queryKey: ["me", "promotions"],
    queryFn: () =>
      apiRequest<{
        items: PromotionCampaignViewModel[];
        credits: PromotionCreditBalance;
      }>("/api/me/promotions"),
    enabled: databaseEnabled,
  });
  const posts = useQuery({
    queryKey: ["me", "posts", "promotion-picker"],
    queryFn: () => apiRequest<ManagedPostPage>("/api/me/posts?manage=1&limit=100"),
    enabled: databaseEnabled,
  });
  const promotablePosts = useMemo(
    () =>
      (posts.data?.items ?? []).filter(
        (item) =>
          item.auditStatus === "approved" &&
          item.publicationState === "published",
      ),
    [posts.data],
  );
  const mutate = useMutation({
    mutationFn: (input: { action: "create" | "submit" | "cancel"; id?: string }) => {
      if (input.action === "create") {
        return apiRequest<PromotionCampaignViewModel>("/api/me/promotions", {
          method: "POST",
          body: JSON.stringify({
            postId,
            requestedImpressions: size,
            targeting: {
              ...(campus.trim() ? { campus: campus.trim() } : {}),
              topics: topics
                .split(/[，,]/)
                .map((item) => item.trim())
                .filter(Boolean)
                .slice(0, 5),
              interests: [],
            },
            idempotencyKey: `promotion-draft:${crypto.randomUUID()}`,
          }),
        });
      }
      return apiRequest<PromotionCampaignViewModel>("/api/me/promotions", {
        method: "PATCH",
        body: JSON.stringify({
          promotionOrderId: input.id,
          action: input.action,
        }),
      });
    },
    onSuccess: async (_data, variables) => {
      setError("");
      setNotice(
        variables.action === "create"
          ? "推广草稿已保存。确认额度和定向后再送审。"
          : variables.action === "submit"
            ? "已预占展示额度并提交审核。拒审会自动退回未使用额度。"
            : "推广已取消，未使用额度已释放。",
      );
      await queryClient.invalidateQueries({ queryKey: ["me", "promotions"] });
    },
    onError: (caught) => {
      setNotice("");
      setError(caught instanceof Error ? caught.message : "推广操作失败，请重试。");
    },
  });
  const credits = promotions.data?.credits;

  return (
    <main className="mx-auto min-h-screen max-w-[760px] space-y-4 px-4 pb-[calc(env(safe-area-inset-bottom)+8rem)] sm:px-5">
      <header className="frosted-nav sticky top-0 z-20 -mx-4 flex min-h-[72px] items-center gap-3 border-b border-border/45 bg-background/85 px-4 backdrop-blur-md sm:-mx-5 sm:px-5">
        <Button asChild variant="ghost" size="icon" className="size-11 rounded-[14px] border border-border/45 bg-card/70" aria-label="返回内容管理">
          <Link href="/creator-center"><ArrowLeft className="size-4.5" /></Link>
        </Button>
        <div className="min-w-0"><h1 className="text-xl font-black">帖子推广</h1><p className="mt-1 text-xs text-muted-foreground">只推广已发布内容，不改变自然推荐分数</p></div>
      </header>

      {!databaseEnabled ? (
        <section className="theme-card rounded-[22px] p-6 text-center text-sm text-muted-foreground">推广账本只在数据库验收模式可用。</section>
      ) : null}
      <section className="grid grid-cols-3 gap-2">
        {([
          { label: "可用", value: credits?.available ?? 0, Icon: WalletCards },
          { label: "已预占", value: credits?.reserved ?? 0, Icon: PauseCircle },
          { label: "已完成", value: credits?.consumed ?? 0, Icon: CheckCircle2 },
        ] satisfies Array<{ label: string; value: number; Icon: LucideIcon }>).map(({ label, value, Icon }) => (
          <div key={label} className="theme-card rounded-[18px] p-3 text-center">
            <Icon className="mx-auto size-4.5 text-primary" />
            <p className="mt-2 text-lg font-black tabular-nums">{Number(value).toLocaleString("zh-CN")}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{label}展示</p>
          </div>
        ))}
      </section>

      <section className="accent-card border border-[var(--tint-blue-border)] bg-[var(--tint-blue)] p-4">
        <div className="flex gap-3"><Megaphone className="mt-0.5 size-5 shrink-0 text-[var(--tint-blue-text)]" /><div><h2 className="text-sm font-extrabold">透明投放规则</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">每 12 条自然内容最多插入 1 条；同一同学每天最多看到 3 条，Pro 最多 1 条。只有画面至少 50% 可见并持续 1 秒才扣 1 次额度。</p></div></div>
      </section>

      <section className="theme-card grid gap-4 rounded-[22px] p-4">
        <div><h2 className="text-base font-extrabold">新建推广草稿</h2><p className="mt-1 text-xs text-muted-foreground">定向只使用校区、公开话题和主动选择的兴趣。</p></div>
        <label className="grid gap-1.5 text-xs font-bold">选择本人帖子
          <CustomSelect
            size="lg"
            value={postId}
            ariaLabel="选择本人帖子"
            placeholder="请选择审核通过的已发布内容"
            options={promotablePosts.map((item) => ({
              value: item.id,
              label: item.title || item.body.slice(0, 30) || "未命名内容",
            }))}
            onChange={(value) => setPostId(value)}
          />
        </label>
        <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="推广展示数">
          {(["500", "2000", "10000"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={size === value} className={cn("min-h-12 rounded-[14px] border text-sm font-bold", size === value ? "border-primary bg-primary/10 text-primary" : "border-border bg-background")} onClick={() => setSize(value)}>{Number(value).toLocaleString("zh-CN")} 次</button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-bold">校区（可选）<Input value={campus} onChange={(event) => setCampus(event.target.value)} maxLength={60} placeholder="如：大学城校区" className="h-12 rounded-[14px]" /></label>
          <label className="grid gap-1.5 text-xs font-bold">公开话题（可选）<Input value={topics} onChange={(event) => setTopics(event.target.value)} maxLength={150} placeholder="学习, 社团（最多 5 个）" className="h-12 rounded-[14px]" /></label>
        </div>
        <Button className="h-12 rounded-[16px] font-extrabold" disabled={!databaseEnabled || !postId || mutate.isPending} onClick={() => mutate.mutate({ action: "create" })}>保存推广草稿</Button>
        {!promotionEnabled ? <p className="text-center text-xs text-muted-foreground">推广购买开关尚未开启；可以检查规则和历史记录，但暂不能送审。</p> : null}
      </section>

      <section className="space-y-3">
        <div className="flex items-end justify-between px-1"><div><h2 className="text-base font-extrabold">推广记录</h2><p className="mt-1 text-xs text-muted-foreground">预算、审核、展示和退回状态都在这里查看。</p></div>{premiumPublic ? <Button asChild variant="outline" size="sm" className="rounded-xl"><Link href="/me/premium">购买额度</Link></Button> : null}</div>
        {promotions.data?.items.length ? promotions.data.items.map((item) => (
          <article key={item.id} className="theme-card rounded-[20px] p-4">
            <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-primary/10 text-primary"><BarChart3 className="size-4.5" /></span><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-extrabold">{item.postTitle}</h3><p className="mt-1 text-xs text-muted-foreground">{statusLabels[item.status] ?? item.status} · {item.deliveredImpressions.toLocaleString("zh-CN")} / {item.requestedImpressions.toLocaleString("zh-CN")} 次</p></div></div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, item.requestedImpressions ? item.deliveredImpressions / item.requestedImpressions * 100 : 0)}%` }} /></div>
            {item.reviewNote ? <p className="mt-3 rounded-xl bg-secondary/55 p-3 text-xs leading-5 text-muted-foreground">平台说明：{item.reviewNote}</p> : null}
            {item.status === "draft" ? <Button className="mt-3 h-11 w-full rounded-[14px]" disabled={!promotionEnabled || mutate.isPending} onClick={() => mutate.mutate({ action: "submit", id: item.id })}>预占额度并送审</Button> : null}
            {["draft", "pending_review", "approved", "active", "paused"].includes(item.status) ? <Button variant="ghost" className="mt-1 h-11 w-full rounded-[14px] text-destructive" disabled={mutate.isPending} onClick={() => mutate.mutate({ action: "cancel", id: item.id })}>取消并释放未使用额度</Button> : null}
          </article>
        )) : <div className="theme-card rounded-[20px] p-8 text-center text-sm text-muted-foreground">还没有推广记录。</div>}
      </section>
      {notice ? <p className="rounded-2xl bg-primary/10 p-3 text-sm font-bold text-primary">{notice}</p> : null}
      {error ? <p className="rounded-2xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
    </main>
  );
}
