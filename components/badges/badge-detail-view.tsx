"use client";

import Link from "next/link";
import {
  ArrowRight,
  Check,
  CircleHelp,
  History,
  Info,
  Route,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { BadgeMedallion } from "@/components/badge-medallion";
import { BadgePageShell } from "@/components/badges/badge-shared";
import { Button } from "@/components/ui/button";
import { buildBadgeDetailViewModel, type BadgeActionTarget, type BadgeDashboardItemView } from "@/lib/badge-experience";
import { badgeMotivation } from "@/lib/badge-benefits";
import { cn, formatRelativeTime } from "@/lib/utils";

export function BadgeDetailView({
  item,
  action,
  owner,
  profileName,
  backHref,
}: {
  item: BadgeDashboardItemView;
  action: BadgeActionTarget;
  owner: boolean;
  profileName: string;
  backHref: string;
}) {
  const detail = buildBadgeDetailViewModel(item, action);
  const motivation = badgeMotivation(item.definition);
  const functional = item.definition.kind === "functional";
  const progressModeDescription =
    item.definition.progressMode === "IMMEDIATE"
      ? "符合规则的进度会在完成后立即记录。"
      : item.definition.progressMode === "PENDING_CONFIRMATION"
        ? "发布或回复后会立即显示待确认进度；审核通过且内容未删除后才计入有效进度。"
        : "只有双方确认或平台确认后的有效贡献才会计入。";
  const lifecycleLabel = item.lifecycle === "expiring"
    ? "即将到期"
    : item.lifecycle === "expired"
      ? "已到期"
      : item.lifecycle === "revoked"
        ? "已撤销"
        : item.lifecycle === "active"
          ? "有效"
          : null;

  return (
    <BadgePageShell
      title={item.definition.name}
      description={owner ? "规则、进度与下一步行动" : `${profileName}公开展示的徽章`}
      backHref={backHref}
    >
      <section className="mt-5 overflow-hidden rounded-[24px] bg-[linear-gradient(145deg,hsl(var(--secondary)/.58),hsl(var(--card)),hsl(var(--primary)/.08))] p-5 shadow-[var(--card-shadow)]">
        <div className="flex items-center gap-4">
          <BadgeMedallion badgeId={item.definition.id} name={item.definition.name} category={item.definition.category} kind={item.definition.kind} level={item.level} earned={item.earned} percent={item.percent} state={item.lifecycle} className="size-[92px] shrink-0" />
          <div className="min-w-0 flex-1">
            <span className="inline-flex rounded-full bg-card/80 px-2.5 py-1 text-[10px] font-bold text-primary">
              {functional ? "功能凭证" : item.earned ? `已获得 · Lv.${item.level}` : "成长中"}
            </span>
            <h2 className="mt-2 text-xl font-black">{item.definition.name}</h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {owner ? item.definition.description : item.definition.publicDescription}
            </p>
          </div>
        </div>
        {item.slot ? (
          <p className="mt-4 rounded-[14px] bg-card/70 px-3 py-2 text-xs font-semibold text-primary">
            {item.slot === 1 ? "当前主徽章" : `当前公开在展示位 ${item.slot}`}
          </p>
        ) : null}
      </section>

      <section
        className="mt-6 rounded-[20px] border border-emerald-500/18 bg-emerald-500/[0.055] p-4"
        data-testid="badge-motivation"
      >
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-emerald-600" />
          <h2 className="font-black">
            {owner ? "为什么值得获得" : "这枚徽章代表什么"}
          </h2>
        </div>
        <strong className="mt-3 block text-sm">{motivation.title}</strong>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          {motivation.value}
        </p>
        <div className="mt-3 grid gap-2 border-t border-emerald-500/15 pt-3 text-xs leading-5 text-muted-foreground">
          <p>
            <span className="font-semibold text-foreground">展示位置：</span>
            {motivation.placement}
          </p>
          <p>
            <span className="font-semibold text-foreground">可信边界：</span>
            {motivation.trustBoundary}
          </p>
        </div>
      </section>

      {owner ? (
        <>
          <section className="mt-6 rounded-[20px] border border-border/55 bg-card p-4">
            <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">有效进度</span><strong>{item.progress}{item.definition.unit}{item.nextTier ? ` / ${item.nextTier.threshold}${item.definition.unit}` : ""}</strong></div>
            {item.pendingProgress ? (
              <div className="mt-2 flex items-center justify-between rounded-[11px] bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <span>待内容确认</span>
                <strong>+{item.pendingProgress}{item.definition.unit}</strong>
              </div>
            ) : null}
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${item.percent}%` }} /></div>
            <p className="mt-2 text-xs font-semibold">{item.nextTier ? `还差 ${detail.remaining}${item.definition.unit}到达「${item.nextTier.label}」` : "已达到当前最高阶段"}</p>
          </section>

          {lifecycleLabel ? (
            <section className="mt-3 flex items-start justify-between gap-3 rounded-[16px] bg-secondary/35 p-4 text-xs">
              <div><span className="text-muted-foreground">徽章状态</span><strong className="mt-1 block">{lifecycleLabel}</strong>{item.revokedReason ? <p className="mt-1 text-muted-foreground">{item.revokedReason}</p> : null}</div>
              <span className="text-right text-muted-foreground">{item.expiresAt ? `有效至 ${new Date(item.expiresAt).toLocaleDateString("zh-CN")}` : "长期有效"}</span>
            </section>
          ) : null}

          <section className="mt-6">
            <div className="flex items-center gap-2"><Route className="size-4 text-primary" /><h2 className="font-black">下一步行动</h2></div>
            <div className="mt-3 rounded-[20px] border border-primary/18 bg-primary/6 p-4">
              <strong className="block">{action.title}</strong>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{action.reason}</p>
              <Button asChild className="mt-4 min-h-11 w-full rounded-[13px]">
                <Link href={action.href}>{action.label}<ArrowRight className="size-4" /></Link>
              </Button>
              <p className="mt-2 text-center text-[10px] text-muted-foreground">打开目标不会直接增加进度，完成有效行为后才会记录。</p>
            </div>
          </section>

          <section className="mt-6 grid gap-3">
            <div className="flex items-center gap-2"><CircleHelp className="size-4 text-primary" /><h2 className="font-black">怎样获得</h2></div>
            <div className="rounded-[18px] border border-border/55 bg-card p-4"><strong className="text-sm">有效条件</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">{item.definition.criteriaText}</p><p className="mt-3 rounded-[13px] bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">{detail.rule}</p><p className="mt-2 rounded-[13px] bg-primary/7 p-3 text-xs leading-5 text-muted-foreground">{progressModeDescription}</p></div>
            <div className="rounded-[18px] bg-secondary/35 p-4"><strong className="text-sm">这些不会计入</strong><ul className="mt-2 grid gap-2 text-xs text-muted-foreground">{detail.excluded.map((entry) => <li key={entry} className="flex items-center gap-2"><span className="size-1.5 rounded-full bg-muted-foreground/50" />{entry}</li>)}</ul></div>
          </section>

          {!functional && item.definition.tiers.length > 1 ? (
            <section className="mt-6">
              <h2 className="font-black">成长阶段</h2>
              <div className="mt-3 grid gap-2">
                {item.definition.tiers.map((tier) => {
                  const unlocked = item.level >= tier.level;
                  return (
                    <div key={tier.level} className={cn("flex min-h-12 items-center gap-3 rounded-[15px] px-3 py-2 text-xs", unlocked ? "bg-primary/9 text-primary" : "bg-secondary/35 text-muted-foreground")}>
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-card font-black">{tier.level}</span>
                      <span className="min-w-0 flex-1"><strong className="block">{tier.label}</strong><span className="text-[10px]">累计 {tier.threshold}{item.definition.unit}{tier.minRating ? ` · 评分不低于 ${tier.minRating}` : ""}</span></span>
                      {unlocked ? <Check className="size-4" /> : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="mt-6">
            <div className="flex items-center gap-2"><History className="size-4 text-primary" /><h2 className="font-black">解锁记录</h2></div>
            <div className="mt-3 overflow-hidden rounded-[18px] border border-border/55 bg-card">
              {item.unlockedAt.length ? item.unlockedAt.map((unlock, index) => (
                <div key={`${unlock.level}-${unlock.at}`} className={cn("flex items-center justify-between p-3 text-xs", index > 0 && "border-t border-border/55")}><span>{item.definition.kind === "growth" ? `解锁 Lv.${unlock.level}` : "首次获得"}</span><time className="text-muted-foreground">{formatRelativeTime(unlock.at)}</time></div>
              )) : <p className="p-4 text-xs text-muted-foreground">尚未获得，完成上方行动后进度会在这里更新。</p>}
            </div>
          </section>
        </>
      ) : (
        <section className="mt-6 rounded-[20px] bg-secondary/35 p-4 text-xs leading-5 text-muted-foreground">
          <Info className="mr-1 inline size-4 text-primary" />
          公开页面只展示徽章含义，不公开准确进度、权限来源、名额或到期时间。
        </section>
      )}

      <section className="mt-6 flex items-start gap-3 rounded-[18px] border border-border/55 p-4">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        <p className="text-xs leading-5 text-muted-foreground">
          {functional ? "此徽章仅说明已有资格。真正权限由服务端资格与权益记录判断，展示或移除不会改变权限。" : "成就记录不会提高推荐权重，也不代表学校官方评价。"}
        </p>
      </section>
    </BadgePageShell>
  );
}
