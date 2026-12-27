"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BarChart3,
  Check,
  CircleGauge,
  Crown,
  Megaphone,
  Palette,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { MockDialog } from "@/components/mock-dialog";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { apiRequest } from "@/lib/api-client";
import {
  COMMERCE_CATALOG,
  type CommerceOrderViewModel,
  type CommerceProductCode,
} from "@/lib/commerce";
import { membershipView, type MembershipSubscriptionViewModel, type MembershipTier, type MembershipViewModel } from "@/lib/membership";
import type { PromotionCreditBalance } from "@/lib/promotion";
import { cn } from "@/lib/utils";
import { isFeaturePublic } from "@/lib/platform-features";

type CommercePageKind = "premium" | "orders";

const tierFeatures: Array<{
  label: string;
  values: Record<MembershipTier, string>;
}> = [
  { label: "草稿容量", values: { free: "30 个", plus: "200 个", pro: "500 个" } },
  { label: "收藏夹", values: { free: "5 个", plus: "30 个", pro: "100 个" } },
  { label: "主题外观", values: { free: "标准主题", plus: "6 套高级主题", pro: "全部高级主题" } },
  { label: "创作数据", values: { free: "核心指标", plus: "多内容对比", pro: "对比与报表导出" } },
  { label: "会员标识", values: { free: "无", plus: "Plus 独立标识", pro: "Pro 独立标识" } },
  { label: "商业广告", values: { free: "标准低频", plus: "频率减半", pro: "不显示第三方广告" } },
  { label: "推广赠送", values: { free: "无", plus: "无", pro: "每月 1,000 次" } },
];

const tierMeta: Record<Exclude<MembershipTier, "free">, {
  name: string;
  summary: string;
  color: string;
}> = {
  plus: {
    name: "Plus",
    summary: "适合希望更好整理内容、使用更多主题的活跃同学。",
    color: "text-primary",
  },
  pro: {
    name: "Pro",
    summary: "适合高频创作者，增加容量、导出和透明推广额度。",
    color: "text-[#6d5bd0] dark:text-[#b9adff]",
  },
};

function formatExpiry(iso: string | null) {
  if (!iso) return "长期有效";
  return `${new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(iso))}到期`;
}

function Header({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <header className="frosted-nav sticky top-0 z-20 -mx-4 border-b border-border/45 bg-background/85 px-4 pb-4 pt-4 backdrop-blur-md sm:-mx-5 sm:px-5">
      <div className="flex items-start gap-3">
        <Button
          asChild
          variant="ghost"
          size="icon"
          aria-label="返回"
          className="size-11 shrink-0 rounded-[14px] border border-border/45 bg-card/70 shadow-cardA"
        >
          <Link href="/me"><ArrowLeft className="size-[18px]" /></Link>
        </Button>
        <div className="min-w-0 flex-1 pt-0.5">
          <h1 className="text-[20px] font-extrabold tracking-tight">{title}</h1>
          <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{description}</p>
        </div>
      </div>
    </header>
  );
}

function AvailabilityNotice({ interactive }: { interactive: boolean }) {
  return (
    <section className="accent-card flex items-start gap-3 border-2 border-[var(--tint-gold-border)] bg-[var(--tint-gold)] p-3.5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[14px] bg-white/70 text-[var(--tint-gold-text)]">
        <ShieldCheck className="size-5" />
      </span>
      <div>
        <p className="text-sm font-extrabold text-[var(--tint-gold-text)]">
          {interactive ? "本地 QA 验收模式" : "权益预览 · 暂未开放"}
        </p>
        <p className="mt-1 text-xs leading-5 text-foreground/65">
          {interactive
            ? "只验证订单、权益和退款流程，不连接支付机构，也不会真实扣款。"
            : "支付能力接入并完成退款、监控和合规验收后才会开放。认证和自然推荐权重永不出售。"}
        </p>
      </div>
    </section>
  );
}

export function CommercePreviewClient({
  kind,
  availability,
}: {
  kind: CommercePageKind;
  availability?: {
    featureEnabled: boolean;
    mockPaymentAvailable: boolean;
    qaMode?: boolean;
  };
}) {
  const databaseBackend = useDatabaseBackend();
  const bootstrap = useAppBootstrap();
  const promotionPublic = isFeaturePublic(
    bootstrap.data?.features,
    "paidPromotion",
  );
  const paymentPublic = isFeaturePublic(
    bootstrap.data?.features,
    "realPayment",
  );
  const queryClient = useQueryClient();
  const [billingPeriod, setBillingPeriod] = useState<"month" | "year">("year");
  const [orders, setOrders] = useState<CommerceOrderViewModel[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const purchaseAvailable = Boolean(
    availability?.qaMode &&
      availability.featureEnabled &&
      availability.mockPaymentAvailable,
  );
  const membership = useQuery({
    queryKey: ["me", "membership"],
    queryFn: () => apiRequest<MembershipViewModel>("/api/me/membership"),
    enabled: kind === "premium" && databaseBackend,
    placeholderData: membershipView("free"),
  });
  const promotions = useQuery({
    queryKey: ["me", "promotions"],
    queryFn: () =>
      apiRequest<{ credits: PromotionCreditBalance }>("/api/me/promotions"),
    enabled: kind === "premium" && databaseBackend,
  });
  const subscriptions = useQuery({
    queryKey: ["me", "membership-subscriptions"],
    queryFn: () =>
      apiRequest<{ items: MembershipSubscriptionViewModel[] }>("/api/me/subscription"),
    enabled: kind === "premium" && databaseBackend,
  });

  async function loadOrders() {
    setError("");
    try {
      const result = await apiRequest<{ items: CommerceOrderViewModel[] }>(
        "/api/commerce/orders",
      );
      setOrders(
        availability?.qaMode
          ? result.items
          : result.items.filter((item) => !item.testMode),
      );
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "订单加载失败");
    }
  }

  useEffect(() => {
    if (kind === "orders") void loadOrders();
  }, [kind]);

  async function simulatePurchase(productCode: CommerceProductCode) {
    setBusy(productCode);
    setError("");
    setNotice("");
    try {
      const order = await apiRequest<CommerceOrderViewModel>(
        "/api/commerce/orders",
        {
          method: "POST",
          body: JSON.stringify({
            productCode,
            idempotencyKey: `local-preview-order:${crypto.randomUUID()}`,
          }),
        },
      );
      await apiRequest(`/api/commerce/orders/${order.id}/mock-pay`, {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: `local-preview-payment:${crypto.randomUUID()}`,
        }),
      });
      setNotice("本地验收权益已更新；本操作没有产生真实扣款。");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me", "membership"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "promotions"] }),
        queryClient.invalidateQueries({ queryKey: ["me", "entitlements"] }),
      ]);
    } catch (purchaseError) {
      setError(purchaseError instanceof Error ? purchaseError.message : "验收操作失败");
    } finally {
      setBusy(null);
    }
  }

  async function cancelRenewal(subscriptionId: string) {
    setCancelBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ items: MembershipSubscriptionViewModel[] }>("/api/me/subscription", {
        method: "POST",
        body: JSON.stringify({
          action: "cancel_renewal",
          subscriptionId,
          reason: "用户在会员中心主动取消自动续费",
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      queryClient.setQueryData(["me", "membership-subscriptions"], result);
      setNotice("自动续费已取消，当前权益可继续使用到本期结束。");
      setCancelOpen(false);
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "取消自动续费失败");
    } finally {
      setCancelBusy(false);
    }
  }

  if (kind === "orders") {
    return (
      <main className="mx-auto min-h-screen max-w-[620px] space-y-4 px-4 pb-[calc(env(safe-area-inset-bottom)+8rem)] sm:px-5">
        <Header title="我的订单" description="查看个人会员、主题、圈子名额和推广额度记录。" />
        <AvailabilityNotice interactive={purchaseAvailable} />
        <section className="theme-card overflow-hidden rounded-[22px]">
          <div className="flex items-center justify-between border-b border-border/45 px-4 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold">
              <ReceiptText className="size-4 text-primary" />订单记录
            </h2>
            <Button variant="ghost" size="sm" className="rounded-xl" onClick={() => void loadOrders()}>
              <RefreshCw className="size-4" />刷新
            </Button>
          </div>
          {orders.length ? (
            <div className="divide-y divide-border/45">
              {orders.map((item) => (
                <article key={item.id} className="flex min-h-20 items-center gap-3 px-4 py-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-primary/10 text-primary">
                    <ReceiptText className="size-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{item.productName}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(new Date(item.createdAt))}
                      {item.testMode ? " · 本地验收记录" : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-extrabold">¥{(item.amountMinor / 100).toFixed(0)}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{item.status === "paid" ? "已完成" : item.status === "refunded" ? "已退款" : "处理中"}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="p-10 text-center text-sm text-muted-foreground">暂无可展示的订单。</div>
          )}
        </section>
        {error ? <p className="rounded-2xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      </main>
    );
  }

  const current = membership.data ?? membershipView("free");
  const renewableSubscription = subscriptions.data?.items.find(
    (item) => item.renews && item.tier === current.tier,
  );
  const subscriptionCatalog = COMMERCE_CATALOG.filter(
    (item) => item.kind === "personal_subscription" && item.billingPeriod === billingPeriod,
  );
  const addOns = COMMERCE_CATALOG.filter(
    (item) => item.kind === "one_time" && !item.code.startsWith("PROMOTION_CREDIT"),
  );
  const promotionPacks = COMMERCE_CATALOG.filter((item) => item.code.startsWith("PROMOTION_CREDIT"));

  return (
    <main className="mx-auto min-h-screen max-w-[860px] space-y-5 px-4 pb-[calc(env(safe-area-inset-bottom)+9rem)] sm:px-5">
      <Header
        title="个人 Plus 与 Pro"
        description="基础发布、私信、定时发布、申诉和核心创作数据始终免费。"
      />
      <AvailabilityNotice interactive={purchaseAvailable} />

      <section className="theme-card flex flex-wrap items-center gap-3 rounded-[22px] p-4">
        <span className="grid size-12 place-items-center rounded-[17px] bg-primary/10 text-primary">
          <Crown className="size-5.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">当前方案</p>
          <p className="mt-0.5 text-lg font-black">{current.label}</p>
          {current.active ? <p className="mt-1 text-xs text-muted-foreground">{formatExpiry(current.expiresAt)}</p> : null}
        </div>
        <div className="rounded-[14px] bg-secondary/65 px-3 py-2 text-right">
          <p className="text-[11px] text-muted-foreground">可用推广额度</p>
          <p className="text-base font-black tabular-nums">{promotions.data?.credits.available ?? 0} 次</p>
        </div>
        {renewableSubscription ? (
          <Button type="button" variant="ghost" className="min-h-11 rounded-[13px] text-muted-foreground" onClick={() => setCancelOpen(true)}>
            取消自动续费
          </Button>
        ) : current.active ? (
          <span className="text-xs text-muted-foreground">本期结束后不会自动续费</span>
        ) : null}
      </section>

      <section className="space-y-3">
        <div className="mx-auto grid max-w-[380px] grid-cols-2 rounded-[18px] bg-secondary/70 p-1" role="group" aria-label="计费周期">
          {(["month", "year"] as const).map((period) => (
            <button
              key={period}
              type="button"
              aria-pressed={billingPeriod === period}
              className={cn(
                "min-h-11 rounded-[14px] text-sm font-bold",
                billingPeriod === period ? "bg-card shadow-cardA" : "text-muted-foreground",
              )}
              onClick={() => setBillingPeriod(period)}
            >
              {period === "month" ? "月付" : "年付"}
            </button>
          ))}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {subscriptionCatalog.map((plan) => {
            const tier: Exclude<MembershipTier, "free"> = plan.entitlementKey === "personal.pro" ? "pro" : "plus";
            const monthly = COMMERCE_CATALOG.find((item) => item.entitlementKey === plan.entitlementKey && item.billingPeriod === "month");
            const saving = plan.billingPeriod === "year" && monthly ? monthly.amountMinor * 12 - plan.amountMinor : 0;
            return (
              <article key={plan.code} className={cn("theme-card relative overflow-hidden rounded-[24px] border p-5", tier === "pro" ? "border-[#7c6ce0]/35" : "border-primary/30")}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className={cn("text-xl font-black", tierMeta[tier].color)}>{tierMeta[tier].name}</h2>
                    <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{tierMeta[tier].summary}</p>
                  </div>
                  <span className={cn("grid size-11 shrink-0 place-items-center rounded-[16px]", tier === "pro" ? "bg-[#7c6ce0]/12 text-[#6d5bd0]" : "bg-primary/10 text-primary")}>
                    {tier === "pro" ? <CircleGauge className="size-5" /> : <Sparkles className="size-5" />}
                  </span>
                </div>
                <div className="mt-5 flex items-end gap-1">
                  <span className="pb-1 text-sm font-bold">¥</span>
                  <strong className="text-4xl font-black tracking-[-0.05em]">{(plan.amountMinor / 100).toFixed(0)}</strong>
                  <span className="pb-1 text-sm text-muted-foreground">/{plan.billingPeriod === "year" ? "年" : "月"}</span>
                </div>
                {saving > 0 ? <p className="mt-1 text-xs font-bold text-[#c75847]">全年真实节省 ¥{(saving / 100).toFixed(0)}</p> : null}
                <ul className="mt-5 grid gap-2.5 border-t border-border/45 pt-4 text-[13px]">
                  {tierFeatures.slice(0, 5).map((feature) => (
                    <li key={feature.label} className="flex items-center gap-2">
                      <Check className="size-4 shrink-0 text-primary" />
                      <span className="text-muted-foreground">{feature.label}</span>
                      <strong className="ml-auto text-right">{feature.values[tier]}</strong>
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-5 h-12 w-full rounded-[16px] font-extrabold"
                  disabled={!purchaseAvailable || busy !== null}
                  onClick={() => void simulatePurchase(plan.code)}
                >
                  {busy === plan.code ? <><RefreshCw className="size-4 animate-spin" />处理中</> : purchaseAvailable ? "QA 模拟开通" : "暂未开放"}
                </Button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="theme-card overflow-hidden rounded-[22px]">
        <div className="border-b border-border/45 px-4 py-3.5">
          <h2 className="text-base font-extrabold">完整权益对比</h2>
          <p className="mt-1 text-xs text-muted-foreground">会员标识与校园认证分别展示，二者没有继承关系。</p>
        </div>
        <div className="overflow-x-auto">
          <table className="table-modern w-full min-w-[560px] text-left text-xs">
            <thead className="bg-secondary/45 text-muted-foreground">
              <tr><th className="px-4 py-3">权益</th><th className="px-3 py-3">免费</th><th className="px-3 py-3">Plus</th><th className="px-3 py-3">Pro</th></tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {tierFeatures.map((feature) => (
                <tr key={feature.label}><th className="px-4 py-3 font-bold">{feature.label}</th><td className="px-3 py-3 text-muted-foreground">{feature.values.free}</td><td className="px-3 py-3">{feature.values.plus}</td><td className="px-3 py-3 font-bold">{feature.values.pro}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="px-1"><h2 className="text-base font-extrabold">单次增值项</h2><p className="mt-1 text-xs text-muted-foreground">只售外观与容量。未来的纪念收藏也会明确标注为装扮，不进入成长徽章册，不包含认证、圈子名额或自然流量。</p></div>
        <div className="theme-card divide-y divide-border/40 overflow-hidden rounded-[22px]">
          {addOns.map((item) => (
            <article key={item.code} className="flex min-h-[84px] items-center gap-3 px-4 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-primary/10 text-primary"><Palette className="size-4.5" /></span>
              <div className="min-w-0 flex-1"><p className="text-sm font-bold">{item.name}</p><p className="mt-1 text-[11px] leading-4 text-muted-foreground">{item.description}</p></div>
              <Button variant="outline" size="sm" className="rounded-xl" disabled={!purchaseAvailable || busy !== null} onClick={() => void simulatePurchase(item.code)}>¥{(item.amountMinor / 100).toFixed(0)}</Button>
            </article>
          ))}
        </div>
      </section>

      {promotionPublic ? <section className="space-y-3">
        <div className="px-1"><h2 className="flex items-center gap-2 text-base font-extrabold"><Megaphone className="size-4.5 text-primary" />帖子推广包</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">只推广本人已有帖子；审核通过后按“50% 可见且持续 1 秒”的有效展示扣减，推广内容始终有标识。</p></div>
        <div className="grid gap-2 sm:grid-cols-3">
          {promotionPacks.map((item) => (
            <article key={item.code} className="theme-card rounded-[20px] p-4">
              <BarChart3 className="size-5 text-primary" />
              <h3 className="mt-3 text-sm font-extrabold">{item.name}</h3>
              <p className="mt-1 min-h-10 text-[11px] leading-5 text-muted-foreground">{item.description}</p>
              <Button variant="outline" className="mt-3 w-full rounded-xl" disabled={!purchaseAvailable || busy !== null} onClick={() => void simulatePurchase(item.code)}>¥{(item.amountMinor / 100).toFixed(0)}</Button>
            </article>
          ))}
        </div>
        <Button asChild variant="outline" className="h-12 w-full rounded-[16px]"><Link href="/me/promotions"><Megaphone className="size-4" />管理帖子推广</Link></Button>
      </section> : null}

      {notice ? <p className="rounded-2xl border border-primary/20 bg-primary/10 p-3 text-sm font-bold text-primary">{notice}</p> : null}
      {error ? <p className="rounded-2xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
      {paymentPublic ? <Button asChild variant="outline" className="h-12 w-full rounded-[16px]"><Link href="/me/orders"><ReceiptText className="size-4" />查看订单记录</Link></Button> : null}
      <MockDialog
        open={cancelOpen}
        title="取消会员自动续费？"
        description="取消后不会再自动扣款，当前 Plus/Pro 权益仍可使用到本期结束。已经使用的推广额度和单次商品不会因此重置。"
        onClose={() => !cancelBusy && setCancelOpen(false)}
        actions={<><Button type="button" variant="outline" onClick={() => setCancelOpen(false)}>暂不取消</Button><Button type="button" variant="destructive" disabled={!renewableSubscription || cancelBusy} onClick={() => renewableSubscription && void cancelRenewal(renewableSubscription.id)}>{cancelBusy ? "处理中" : "确认取消续费"}</Button></>}
      />
    </main>
  );
}
