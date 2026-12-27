"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle2,
  History,
  Shield,
  Sparkles,
  Target,
  UserRoundCheck,
} from "lucide-react";

import { BadgeGlyph } from "@/components/badge-glyph";
import { BadgeMedallion } from "@/components/badge-medallion";
import {
  FunctionalBadgeCatalogContent,
  GrowthBadgeCatalogContent,
} from "@/components/badges/badge-catalog-view";
import {
  BadgePageShell,
  type BadgeShowcaseLayout,
  ShowcaseCabinet,
  ShowcaseEditorSheet,
} from "@/components/badges/badge-shared";
import { MediaImage } from "@/components/media-image";
import { MembershipMark } from "@/components/membership-mark";
import { IdentityMark } from "@/components/identity-mark";
import { BadgeNameplate } from "@/components/badge-nameplate";
import { CommunityRoleMark } from "@/components/community-role-mark";
import { getFunctionalBadgeViewModels } from "@/lib/badges";
import type { CampusAccessStatus } from "@/lib/campus-capabilities";
import { publicIdentityStatus } from "@/lib/campus-capabilities";
import {
  buildBadgeHubViewModel,
  type BadgeCenterTab,
  type BadgeDashboardItemView,
} from "@/lib/badge-experience";
import {
  growthStageProgress,
  type EntitlementViewModel,
  type GrowthSummaryViewModel,
  type IdentityMarkViewModel,
} from "@/lib/identity-recognition";
import type { MissionProgressViewModel } from "@/lib/missions";
import type { MembershipViewModel } from "@/lib/membership";
import { cn } from "@/lib/utils";
import { mediaImageSrc } from "@/lib/media-variants";

export type BadgeProfileSummary = {
  nickname: string;
  initials: string;
  avatarUrl?: string | null;
  avatarMediaId?: string | null;
};

function remainingText(item: BadgeDashboardItemView) {
  if (!item.nextTier) return "已达到当前最高阶段";
  const remaining = Math.max(0, item.nextTier.threshold - item.progress);
  return `还差 ${remaining}${item.definition.unit}`;
}

function formatMonthDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "获得日期待确认";
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function normalizeTab(value: string | null): BadgeCenterTab {
  if (value === "badges" || value === "permissions") return value;
  return "overview";
}

function IdentityGrowthCard({
  status,
  mark,
  growth,
  profile,
}: {
  status: CampusAccessStatus;
  mark?: IdentityMarkViewModel | null;
  growth: GrowthSummaryViewModel;
  profile: BadgeProfileSummary;
}) {
  const publicStatus = publicIdentityStatus(status);
  const verified = publicStatus === "verified";
  const pending = publicStatus === "pending";
  const statusLabel = verified
    ? "身份已认证"
    : pending
      ? "认证审核中"
      : "身份待认证";
  const stage = growthStageProgress(growth);

  return (
    <Link
      href="/me/badges/identity"
      className="tap-feedback mt-4 block rounded-xl2 border border-primary/20 bg-primary/8 p-4"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-[18px] bg-background text-xl font-black text-primary shadow-cardA border border-primary/15">
          {profile.avatarUrl ? (
            <img
              src={
                mediaImageSrc(profile.avatarUrl, "avatar_192") ??
                profile.avatarUrl
              }
              alt={`${profile.nickname}的头像`}
              width={192}
              height={192}
              loading="lazy"
              decoding="async"
              className="size-full object-cover"
            />
          ) : profile.avatarMediaId ? (
            <MediaImage
              assetId={profile.avatarMediaId}
              alt={`${profile.nickname}的头像`}
              className="size-full object-cover"
            />
          ) : (
            profile.initials
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <strong className="truncate text-[16px] font-bold">{profile.nickname}</strong>
            <span
              className={cn(
                "rounded-[8px] px-2 py-1 text-[10px] font-bold",
                verified
                  ? "bg-primary/15 text-primary"
                  : pending
                    ? "bg-amber-500/15 text-amber-700"
                    : "bg-secondary text-muted-foreground",
              )}
            >
              {statusLabel}
            </span>
            {verified && mark?.shortLabel ? (
              <span className="text-[11px] font-semibold text-muted-foreground">
                · {mark.shortLabel}
              </span>
            ) : null}
          </span>
          <span className="mt-1.5 flex items-baseline gap-2">
            <strong className="text-[22px] font-bold tracking-tight text-primary">
              {growth.stage} Lv.{stage.level}
            </strong>
            <span className="text-[12px] font-semibold tabular-nums text-primary bg-primary/12 rounded-full px-2 py-0.5">
              {growth.score} 成长值
            </span>
          </span>
        </span>
        <ArrowRight className="mt-1 size-5 shrink-0 text-primary" />
      </div>

      <div className="mt-4 rounded-[14px] bg-background/70 p-3.5 border border-primary/15">
        <div className="flex items-center justify-between gap-3 text-[11px] font-bold">
          <span className="text-primary/80">
            {growth.nextStage
              ? `下一阶段 · ${growth.nextStage}`
              : "当前已达到最高阶段"}
          </span>
          <strong className="tabular-nums text-primary">
            {growth.nextThreshold
              ? `${growth.score}/${growth.nextThreshold}`
              : growth.score}
          </strong>
        </div>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-secondary/60">
          <div
            className="h-full rounded-full bg-[var(--theme-gradient-primary)] transition-[width] duration-300 shadow-cardA"
            style={{ width: `${stage.percent}%` }}
          />
        </div>
        <p className="mt-2 text-[12px] font-medium text-primary/70">
          {growth.nextStage
            ? `还差 ${growth.remaining} 成长值升级`
            : "新的可信经历仍会记录在成长流水中"}
        </p>
      </div>
    </Link>
  );
}

function PrimaryGoal({
  item,
  ongoingCount,
}: {
  item: BadgeDashboardItemView | null;
  ongoingCount: number;
}) {
  return (
    <section className="mt-6">
      <div className="flex items-center gap-2 mb-1">
        <div className="accent-icon bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]">
          <Target className="size-4.5" />
        </div>
        <h2 className="text-[15px] font-black">最近目标</h2>
      </div>
      {item ? (
        <Link
          href={`/me/badges/${item.definition.id}`}
          className="tap-feedback mt-3 block accent-card p-4"
        >
          <div className="flex items-start gap-3">
            <div className="rounded-[18px] bg-secondary/40 p-1.5 border border-border/40 shadow-sm">
              <BadgeMedallion
                badgeId={item.definition.id}
                name={item.definition.name}
                category={item.definition.category}
                kind={item.definition.kind}
                level={item.level}
                earned={item.earned}
                percent={item.percent}
                className="size-[58px]"
              />
            </div>
            <span className="min-w-0 flex-1">
              <span className="inline-block text-[10px] font-black bg-[var(--tint-coral)] text-[var(--tint-coral-text)] rounded-full px-2 py-0.5 border border-[var(--tint-coral-border)]">
                当前重点
              </span>
              <strong className="mt-1.5 block text-[15px] font-bold">{item.definition.name}</strong>
              <span className="mt-1 line-clamp-2 block text-[12px] leading-5 text-muted-foreground">
                {item.definition.publicDescription}
              </span>
            </span>
            <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
          </div>
          <div className="mt-4 rounded-[14px] bg-secondary/40 p-3 border border-border/30">
            <div className="h-2.5 overflow-hidden rounded-full bg-secondary/70">
              <div
                className="h-full rounded-full bg-[var(--theme-gradient-primary)] shadow-cardA"
                style={{ width: `${item.percent}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 text-[11px] font-bold">
              <span className="text-muted-foreground">{remainingText(item)}</span>
              <strong className="tabular-nums text-primary">
                {item.progress}/{item.nextTier?.threshold ?? item.progress}
              </strong>
            </div>
          </div>
        </Link>
      ) : (
        <div className="mt-3 accent-card border-dashed border-2 p-5 text-[13px] font-medium text-muted-foreground text-center">
          当前成长路线都已完成，新的校园经历会继续记录在这里。
        </div>
      )}
      {ongoingCount > 1 ? (
        <Link
          href="/me/badges?tab=badges&filter=progress"
          className="tap-feedback mt-2.5 flex h-12 items-center justify-between accent-card px-4 text-[13px] font-bold text-primary"
        >
          还有 {ongoingCount - 1} 项目标正在进行
          <ArrowRight className="size-4" />
        </Link>
      ) : null}
    </section>
  );
}

function MissionOverview({
  items,
}: {
  items: MissionProgressViewModel[];
}) {
  if (!items.length) return null;
  const visible = [...items]
    .sort((a, b) => Number(a.status === "completed") - Number(b.status === "completed"))
    .slice(0, 3);
  return (
    <section className="mt-6">
      <div className="flex items-center gap-2 mb-1">
        <div className="accent-icon bg-[var(--tint-gold)] text-[#6b4d0a] border border-[var(--tint-gold-border)]">
          <CheckCircle2 className="size-4.5" />
        </div>
        <h2 className="text-[15px] font-black">成长行动</h2>
        <span className="ml-auto text-[11px] font-bold text-muted-foreground">
          自动记录
        </span>
      </div>
      <div className="mt-3 grid gap-3">
        {visible.map((item) => (
          <article key={`${item.code}:${item.periodKey}`} className="accent-card p-3.5">
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  "mt-0.5 grid size-10 shrink-0 place-items-center rounded-[14px] border",
                  item.status === "completed"
                    ? "bg-[var(--tint-teal)] border-[var(--tint-teal-border)] text-[var(--tint-teal-text)]"
                    : "bg-[var(--tint-ink)] border-[var(--tint-ink-border)] text-[#3f5158]",
                )}
              >
                {item.status === "completed" ? (
                  <CheckCircle2 className="size-4.5" />
                ) : (
                  <Target className="size-4.5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3">
                  <strong className="truncate text-[14px] font-bold">{item.title}</strong>
                  <span className="shrink-0 text-[12px] font-black tabular-nums text-primary bg-primary/10 rounded-full px-2 py-0.5">
                    {item.progress}/{item.target}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-[12px] leading-5 text-muted-foreground">
                  {item.description}
                </p>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-secondary/60">
                  <span
                    className="block h-full rounded-full bg-[var(--theme-gradient-primary)] shadow-sm"
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
                {item.reward?.granted ? (
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-[10px] bg-[var(--tint-teal)] border border-[var(--tint-teal-border)] px-2 py-0.5 text-[11px] font-black text-[var(--tint-teal-text)]">
                    <CheckCircle2 className="size-3" />
                    已记录：{item.reward.label}
                  </div>
                ) : null}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function GrowthStats({
  earnedCount,
  ongoingCount,
  activeEntitlements,
}: {
  earnedCount: number;
  ongoingCount: number;
  activeEntitlements: number;
}) {
  return (
    <section className="mt-6">
      <div className="flex items-center gap-2 mb-1">
        <div className="accent-icon bg-[var(--tint-coral)] text-[var(--tint-coral-text)] border border-[var(--tint-coral-border)]">
          <Target className="size-4.5" />
        </div>
        <h2 className="text-[15px] font-black">我的成长数据</h2>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <Link
          href="/me/badges?tab=badges"
          className="tap-feedback min-w-0 accent-card py-4 text-center"
        >
          <strong className="block text-[22px] font-black tabular-nums text-[var(--tint-teal-text)]">
            {earnedCount}
          </strong>
          <span className="mt-1 block text-[11px] font-bold text-muted-foreground">
            已获得徽章
          </span>
        </Link>
        <Link
          href="/me/badges?tab=badges&filter=progress"
          className="tap-feedback min-w-0 accent-card py-4 text-center"
        >
          <strong className="block text-[22px] font-black tabular-nums text-[var(--tint-blue-text)]">
            {ongoingCount}
          </strong>
          <span className="mt-1 block text-[11px] font-bold text-muted-foreground">
            进行中
          </span>
        </Link>
        <Link
          href="/me/badges?tab=permissions"
          className="tap-feedback min-w-0 accent-card py-4 text-center"
        >
          <strong className="block truncate text-[14px] font-black text-[var(--tint-coral-text)] px-1">
            {activeEntitlements ? `${activeEntitlements}项` : "普通"}
          </strong>
          <span className="mt-1 block text-[11px] font-bold text-muted-foreground">
            当前权限
          </span>
        </Link>
      </div>
    </section>
  );
}

function RecognitionSystemGuide({
  membership,
  membershipVisible,
}: {
  membership?: MembershipViewModel;
  membershipVisible: boolean;
}) {
  const entries = [
    {
      key: "identity",
      label: "校园认证",
      detail: "核验学生、校友或教职关系，永不出售。",
      icon: BadgeCheck,
      tone: "bg-[var(--tint-blue)] text-[var(--tint-blue-text)] border-[var(--tint-blue-border)]",
    },
    {
      key: "growth",
      label: "成长徽章",
      detail: "所有邮箱账号都可解锁，由有效发布、互动和互助累积。",
      icon: Award,
      tone: "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border-[var(--tint-teal-border)]",
    },
    {
      key: "role",
      label: "社区角色",
      detail: "圈主等角色只在所属资源内生效，可撤销。",
      icon: Shield,
      tone: "bg-[var(--tint-coral)] text-[var(--tint-coral-text)] border-[var(--tint-coral-border)]",
    },
    ...(membershipVisible ? [{
      key: "membership",
      label: "会员标识",
      detail: membership?.active
        ? `当前为 ${membership.label}，只代表外观与容量权益。`
        : "Plus / Pro 只代表订阅权益，不等于认证或成就。",
      icon: Sparkles,
      tone: "bg-violet-500/10 text-violet-700 border-violet-500/20 dark:text-violet-300",
    }] : []),
  ] as const;

  return (
    <section className="mt-6" aria-labelledby="recognition-system-title">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 id="recognition-system-title" className="text-[15px] font-black">
            {membershipVisible ? "四种标识，各管一件事" : "三种标识，各管一件事"}
          </h2>
          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
            名字旁可以同时出现，但含义、来源和权限完全独立。
          </p>
        </div>
        {membershipVisible ? <MembershipMark tier={membership?.tier} /> : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {entries.map((entry) => {
          const Icon = entry.icon;
          return (
            <article key={entry.key} className="accent-card min-w-0 p-3">
              <span className={cn("grid size-9 place-items-center rounded-[12px] border", entry.tone)}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <strong className="mt-2.5 block text-[13px]">{entry.label}</strong>
              <p className="mt-1 text-[10px] leading-[17px] text-muted-foreground">
                {entry.detail}
              </p>
            </article>
          );
        })}
      </div>
      <p className="mt-2.5 rounded-[12px] bg-secondary/45 px-3 py-2 text-[10px] leading-[17px] text-muted-foreground">
        {membershipVisible
          ? "可购买的纪念收藏与主题属于“装扮”，不会进入成长徽章册，也不会获得认证、社区角色或推荐加权。"
          : "认证、成长徽章和社区角色来源不同，均不能相互替代或继承。"}
      </p>
      <div className="mt-3 rounded-[14px] border border-border/55 bg-card/70 p-3" data-testid="recognition-mark-preview">
        <p className="text-[11px] font-bold">标识组合示例</p>
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
          <strong className="text-sm">林同学</strong>
          <IdentityMark
            identity={{
              type: "student",
              label: "学生身份已认证",
              shortLabel: "学生认证",
              status: "verified",
              subjectId: "preview",
              subjectType: "user",
            }}
            variant="icon"
            interactive={false}
          />
          <BadgeNameplate badge={{ id: "warm-commenter", name: "友善互动", kind: "growth", level: 2 }} compact />
          {membershipVisible ? <MembershipMark tier="plus" compact /> : null}
          <CommunityRoleMark role={{ role: "owner", label: "圈主", scope: "英语口语练习圈" }} />
        </div>
        <p className="mt-2 text-[10px] leading-[17px] text-muted-foreground">
          {membershipVisible
            ? "以下仅演示不同标识如何并列，不代表你的当前状态。认证全站显示；主成长徽章由用户选择；会员标识随订阅显示；社区角色只在对应圈子的内容与成员页出现。"
            : "以下仅演示不同标识如何并列，不代表你的当前状态。认证全站显示；主成长徽章由用户选择；社区角色只在对应圈子的内容与成员页出现。"}
        </p>
      </div>
    </section>
  );
}

function IdentityEntry({
  status,
  mark,
}: {
  status: CampusAccessStatus;
  mark?: IdentityMarkViewModel | null;
}) {
  const publicStatus = publicIdentityStatus(status);
  const verified = publicStatus === "verified";
  const pending = publicStatus === "pending";
  const actionLabel = verified
    ? "管理认证身份"
    : pending
      ? "查看认证进度"
      : "开始身份认证";
  return (
    <Link
      href="/me/badges/identity"
      aria-label={actionLabel}
      className="tap-feedback mt-6 flex min-h-[76px] items-center gap-3 accent-card p-4"
    >
      <span className="accent-icon bg-[var(--tint-blue)] text-[var(--tint-blue-text)] border border-[var(--tint-blue-border)]">
        <UserRoundCheck className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block text-[14px] font-black">身份认证</strong>
        <span className="mt-1 line-clamp-2 block text-[12px] leading-5 text-muted-foreground">
          {verified
            ? `当前身份类型：${mark?.shortLabel ?? "已认证"}，更多身份可继续申请`
            : pending
              ? "认证正在审核，可查看当前进度"
              : "认证增加可信度，不限制基础社区功能"}
        </span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

function RecentUnlocks({
  recent,
}: {
  recent: ReturnType<typeof buildBadgeHubViewModel>["recent"];
}) {
  return (
    <section className="mt-6">
      <div className="flex items-center gap-2 mb-1">
        <div className="accent-icon bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]">
          <History className="size-4.5" />
        </div>
        <h2 className="text-[15px] font-black">最近获得</h2>
      </div>
      <div className="mt-3 grid gap-3">
        {recent.length ? (
          recent.map((unlock) => (
            <Link
              key={`${unlock.item.definition.id}-${unlock.level}-${unlock.at}`}
              href={`/me/badges/${unlock.item.definition.id}`}
              className="tap-feedback flex min-h-[72px] items-center gap-3 accent-card p-3.5"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-[15px] bg-[var(--tint-gold)] border border-[var(--tint-gold-border)]">
                <BadgeGlyph
                  badgeId={unlock.item.definition.id}
                  name={unlock.item.definition.name}
                  decorative
                  className="size-8"
                />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-[14px] font-bold">
                  {unlock.item.definition.name}
                </strong>
                <span className="mt-0.5 block text-[12px] font-medium text-muted-foreground">
                  {unlock.item.definition.kind === "growth"
                    ? `解锁 Lv.${unlock.level}`
                    : "首次获得"}
                </span>
              </span>
              <time
                dateTime={unlock.at}
                className="shrink-0 text-[12px] font-bold tabular-nums text-primary bg-primary/10 rounded-full px-2.5 py-1"
              >
                {formatMonthDay(unlock.at)}
              </time>
            </Link>
          ))
        ) : (
          <div className="accent-card border-dashed border-2 p-5 text-center text-[13px] font-medium text-muted-foreground">
            完成一次真实互动后，解锁记录会出现在这里。
          </div>
        )}
      </div>
    </section>
  );
}

function PublicBadgeHub({
  profileName,
  backHref,
  items,
  hub,
}: {
  profileName: string;
  backHref: string;
  items: BadgeDashboardItemView[];
  hub: ReturnType<typeof buildBadgeHubViewModel>;
}) {
  const publicItems = items.filter(
    (item) =>
      item.earned &&
      item.visible &&
      item.definition.showcasePolicy === "public_optional" &&
      item.definition.kind !== "certification" &&
      item.definition.kind !== "role",
  );

  return (
    <BadgePageShell
      title={`${profileName}的徽章册`}
      description="对方主动公开的校园成长记录"
      backHref={backHref}
    >
      <div className="mt-4">
        <ShowcaseCabinet
          showcase={hub.showcase}
          owner={false}
          publicDetailBaseHref={`${backHref}/badges`}
        />
      </div>

      {publicItems.length ? (
        <section className="mt-6">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-bold">公开徽章册</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                已获得并选择公开的校园成长记录
              </p>
            </div>
            <span className="text-xs text-muted-foreground">
              {publicItems.length} 枚
            </span>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {publicItems.map((item) => (
              <Link
                key={item.definition.id}
                href={`${backHref}/badges/${item.definition.id}`}
                className="tap-feedback flex min-h-[94px] items-center gap-3 rounded-2xl border border-border/60 bg-card p-3"
              >
                <BadgeMedallion
                  badgeId={item.definition.id}
                  name={item.definition.name}
                  category={item.definition.category}
                  kind={item.definition.kind}
                  level={item.level}
                  earned
                  percent={100}
                  className="size-14"
                />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-sm">
                    {item.definition.name}
                  </strong>
                  <span className="mt-1 line-clamp-2 block text-xs leading-5 text-muted-foreground">
                    {item.definition.publicDescription}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {hub.showcase.some((entry) => entry.item) ? (
        <div className="mt-6 rounded-2xl bg-secondary/35 p-4 text-xs leading-5 text-muted-foreground">
          <CheckCircle2 className="mr-1 inline size-4 text-primary" />
          这些徽章由 {profileName} 主动公开。它们记录校园经历，不代表学校官方评价。
        </div>
      ) : null}
    </BadgePageShell>
  );
}

export function BadgeHubView({
  owner,
  profileName,
  profile,
  backHref,
  items,
  identity,
  growth,
  entitlements = [],
  missions = [],
  circleEligibility,
  membership,
  membershipVisible = false,
  busy = false,
  onSaveShowcase,
}: {
  owner: boolean;
  profileName: string;
  profile?: BadgeProfileSummary;
  backHref: string;
  items: BadgeDashboardItemView[];
  identity?: { status: CampusAccessStatus; mark?: IdentityMarkViewModel | null };
  growth?: GrowthSummaryViewModel;
  entitlements?: EntitlementViewModel[];
  missions?: MissionProgressViewModel[];
  circleEligibility?: import("@/lib/circle-governance").CircleCreationEligibility;
  membership?: MembershipViewModel;
  membershipVisible?: boolean;
  busy?: boolean;
  onSaveShowcase?: (layout: BadgeShowcaseLayout) => void | Promise<void>;
}) {
  const searchParams = useSearchParams();
  const activeTab = normalizeTab(searchParams.get("tab"));
  const [editingShowcase, setEditingShowcase] = useState(false);
  const hub = useMemo(() => buildBadgeHubViewModel(items), [items]);
  const showcaseOptions = items.filter(
    (item) =>
      item.earned &&
      item.lifecycle !== "expired" &&
      item.lifecycle !== "revoked" &&
      item.definition.showcasePolicy === "public_optional" &&
      item.definition.kind !== "certification" &&
      item.definition.kind !== "role",
  );

  if (!owner)
    return (
      <PublicBadgeHub
        profileName={profileName}
        backHref={backHref}
        items={items}
        hub={hub}
      />
    );

  const activeEntitlements = Math.max(
    entitlements.filter((item) => item.status === "active").length,
    getFunctionalBadgeViewModels(circleEligibility).filter(
      (item) => item.status === "active",
    ).length,
  );
  const tabs = [
    {
      value: "overview",
      label: "概览",
      href: "/me/badges",
      active: activeTab === "overview",
    },
    {
      value: "badges",
      label: "徽章",
      href: "/me/badges?tab=badges",
      active: activeTab === "badges",
    },
    {
      value: "permissions",
      label: "权限",
      href: "/me/badges?tab=permissions",
      active: activeTab === "permissions",
    },
  ];

  return (
    <BadgePageShell
      title="身份与成就"
      description={
        activeTab === "overview"
          ? "身份说明可信度，徽章记录真实经历"
          : activeTab === "badges"
            ? "成长徽章记录校园经历与里程碑，按成长值升级"
            : "功能徽章解锁圈子创建、接单等能力，完成对应任务即可获得"
      }
      backHref={backHref}
      tabs={tabs}
    >
      {activeTab === "badges" ? (
        <GrowthBadgeCatalogContent items={items} />
      ) : activeTab === "permissions" ? (
        <FunctionalBadgeCatalogContent
          items={items}
          circleEligibility={circleEligibility}
          entitlements={entitlements}
          identity={identity?.mark}
        />
      ) : (
        <>
          {identity && growth && profile ? (
            <IdentityGrowthCard
              status={identity.status}
              mark={identity.mark}
              growth={growth}
              profile={profile}
            />
          ) : (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-card/65 p-5 text-sm text-muted-foreground">
              身份与成长数据正在同步，请稍后刷新。
            </div>
          )}

          <RecognitionSystemGuide
            membership={membership}
            membershipVisible={membershipVisible}
          />

          <div className="mt-6">
            <ShowcaseCabinet
              showcase={hub.showcase}
              owner
              onEdit={() => setEditingShowcase(true)}
            />
          </div>

          <PrimaryGoal
            item={hub.primaryGoal}
            ongoingCount={hub.ongoingCount}
          />
          <MissionOverview items={missions} />
          <GrowthStats
            earnedCount={hub.earnedCount}
            ongoingCount={hub.ongoingCount}
            activeEntitlements={activeEntitlements}
          />
          {identity ? (
            <IdentityEntry
              status={identity.status}
              mark={identity.mark}
            />
          ) : null}
          <RecentUnlocks recent={hub.recent} />
        </>
      )}

      <ShowcaseEditorSheet
        open={editingShowcase}
        showcase={hub.showcase}
        items={showcaseOptions}
        busy={busy}
        onClose={() => setEditingShowcase(false)}
        onSave={async (layout) => {
          await onSaveShowcase?.(layout);
          setEditingShowcase(false);
        }}
      />
    </BadgePageShell>
  );
}
