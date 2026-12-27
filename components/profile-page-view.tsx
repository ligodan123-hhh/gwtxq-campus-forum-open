"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronDown,
  ClipboardCheck,
  ContactRound,
  Copy,
  FilePenLine,
  Folder,
  GraduationCap,
  House,
  MapPin,
  Settings,
  Sparkles,
} from "lucide-react";

import { BadgeNameplate, type NameplateBadge } from "@/components/badge-nameplate";
import { DesignationMarks } from "@/components/designation-mark";
import { IdentityMark } from "@/components/identity-mark";
import { MediaImage } from "@/components/media-image";
import { MembershipMark } from "@/components/membership-mark";
import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import type { CampusAccessStatus } from "@/lib/campus-capabilities";
import type {
  GrowthStage,
  IdentityMarkViewModel,
} from "@/lib/identity-recognition";
import type {
  ProfileDisplayField,
  ProfileDisplaySection,
  ProfileSummaryItem,
} from "@/lib/profile";
import type { MembershipTier } from "@/lib/membership";
import type { AccountDesignationType } from "@/lib/community-ops";
import { cn } from "@/lib/utils";
import { getProfileCoverClass } from "@/lib/profile-visuals";
import { mediaImageSrc } from "@/lib/media-variants";
import {
  relationshipHint,
  type RelationshipState,
} from "@/lib/relationships";

export type ProfilePrimaryTab = "posts" | "collections" | "liked";

export type ProfilePageViewModel = {
  owner: boolean;
  userId: string;
  nickname: string;
  initials: string;
  handle?: string;
  bio?: string;
  avatarUrl?: string | null;
  avatarMediaId?: string | null;
  coverUrl?: string | null;
  coverMediaId?: string | null;
  coverTheme?: string;
  campusAccessStatus?: CampusAccessStatus;
  identityMark?: IdentityMarkViewModel | null;
  membershipTier?: MembershipTier | null;
  growthStage?: GrowthStage;
  summary: ProfileSummaryItem[];
  details?: ProfileDisplayField[];
  showcase: Array<NameplateBadge & { href: string }>;
  staffBadges?: Array<NameplateBadge & { href: string }>;
  designations?: AccountDesignationType[];
  badgeBookHref: string;
  stats: Array<{
    key: string;
    label: string;
    value: string | number;
    listAccessible?: boolean;
  }>;
  relationship?: RelationshipState;
  ownerMetrics?: Array<{
    key: string;
    label: string;
    value: string | number;
  }>;
  taskCount?: number;
  management?: {
    label: string;
    description: string;
  } | null;
  contentVisibility?: {
    posts: "visible" | "hidden";
  };
};

type ContentFilter = {
  key: string;
  label: string;
};

const primaryTabs: Array<{ key: ProfilePrimaryTab; label: string }> = [
  { key: "posts", label: "我的发布" },
  { key: "collections", label: "我的收藏" },
  { key: "liked", label: "我赞过的" },
];

export function ProfilePageView({
  model,
  activeTab,
  onTabChange,
  filters,
  activeFilter,
  onFilterChange,
  onStatClick,
  profileActions,
  notice,
  children,
}: {
  model: ProfilePageViewModel;
  activeTab: ProfilePrimaryTab;
  onTabChange: (tab: ProfilePrimaryTab) => void;
  filters?: ContentFilter[];
  activeFilter?: string;
  onFilterChange?: (key: string) => void;
  onStatClick?: (key: string) => void;
  profileActions?: ReactNode;
  notice?: ReactNode;
  children: ReactNode;
}) {
  const coverClass = getProfileCoverClass(model.coverTheme);
  const hasCover = Boolean(model.coverUrl || model.coverMediaId);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [copiedDetail, setCopiedDetail] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");
  const detailCount = model.details?.length ?? 0;
  const followsYou = model.relationship
    ? relationshipHint(model.relationship)
    : null;
  const displayBadges = (() => {
    const merged = [...model.showcase];
    const seen = new Set(merged.map((badge) => badge.id));
    for (const badge of model.staffBadges ?? []) {
      if (seen.has(badge.id)) continue;
      merged.push(badge);
      seen.add(badge.id);
    }
    return merged.slice(0, 3);
  })();
  const mainBadge = displayBadges[0];
  // 自己的主页把「发布」收进「创作数据」，避免同一个数字在顶部和卡片里各出现一次。
  const visibleStats = model.owner
    ? model.stats.filter((stat) => stat.key !== "posts")
    : model.stats;
  const renderStats = (dark: boolean) => (
            <div
              className={cn(
                "grid gap-y-2",
                "border-t pt-2",
                dark ? "border-white/[0.12]" : "border-border/60",
                visibleStats.length === 4 ? "grid-cols-4" : "grid-cols-3",
              )}
            >
              {visibleStats.map((stat) => {
                const interactive = Boolean(onStatClick) && stat.listAccessible === true;
                const Comp = interactive ? "button" : "div";
                return (
                  <Comp
                    key={stat.key}
                    type={interactive ? "button" : undefined}
                    aria-label={
                      interactive
                        ? `查看${stat.label}列表${stat.value === "—" ? "" : `，共 ${stat.value}`}`
                        : undefined
                    }
                    className={cn(
                      "flex min-h-11 min-w-0 flex-col items-center justify-center py-1 text-center",
                      interactive && "tap-feedback rounded-[12px]",
                    )}
                    onClick={() => onStatClick?.(stat.key)}
                  >
                    <p className={cn("num text-[20px] font-bold leading-none tabular-nums tracking-tight", dark ? "text-white" : "text-foreground")}>
                      {stat.value}
                    </p>
                    <p className={cn("mt-1 text-[11px]", dark ? "text-white/80" : "text-muted-foreground")}>
                      {stat.label}
                    </p>
                  </Comp>
                );
              })}
            </div>
  );

  // 仅自定义封面使用图片背景；默认资料区直接展示身份与统计。
  const ownerHero = (
    <div className="-mx-1 pt-1">
      <div className="flex items-center justify-between pb-2 pl-1">
        <h1 className="text-[17px] font-bold">我的</h1>
        <Link prefetch={false}
          href="/settings"
          aria-label="进入设置"
          className="press flex size-11 items-center justify-center rounded-full text-foreground"
        >
          <Settings className="size-[21px]" strokeWidth={1.8} />
        </Link>
      </div>
      <section className={cn("relative overflow-hidden rounded-[18px] px-4 py-3", hasCover ? "bg-pine-deep text-white" : "bg-card text-foreground")}>
        {hasCover ? (
          <>
            {/* 用户自己设置的主页封面做身份卡背景，叠一层松绿渐变保证文字清楚 */}
            {model.coverUrl ? (
              <Image
                src={mediaImageSrc(model.coverUrl, "feed") ?? model.coverUrl}
                alt={`${model.nickname}的主页封面`}
                fill
                sizes="(max-width: 640px) 100vw, 520px"
                className="object-cover"
              />
            ) : (
              <MediaImage
                assetId={model.coverMediaId!}
                alt={`${model.nickname}的主页封面`}
                className="absolute inset-0 size-full"
              />
            )}
            <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-pine-deep/45 via-pine-deep/80 to-pine-deep" />
          </>
        ) : null}
        <div className="relative flex flex-wrap items-center gap-3">
          {model.avatarUrl ? (
            <Image
              src={mediaImageSrc(model.avatarUrl, "avatar_192") ?? model.avatarUrl}
              alt={`${model.nickname}的头像`}
              width={192}
              height={192}
              decoding="async"
              className="size-16 shrink-0 rounded-full border border-border/50 object-cover"
            />
          ) : model.avatarMediaId ? (
            <MediaImage
              assetId={model.avatarMediaId}
              alt={`${model.nickname}的头像`}
              className="size-16 shrink-0 rounded-full border border-border/50"
            />
          ) : (
            <div className="flex size-16 shrink-0 items-center justify-center rounded-full bg-secondary text-[26px] font-black text-primary">
              {model.initials}
            </div>
          )}
          <div className="min-w-[7rem] flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <p className="min-w-0 break-words text-[20px] font-bold leading-7">{model.nickname}</p>
              <IdentityMark status={model.campusAccessStatus} identity={model.identityMark} variant="icon" />
              <MembershipMark tier={model.membershipTier} href="/me/premium" />
            </div>
            {model.handle ? (
              <p className={cn("truncate text-[12px]", hasCover ? "text-white/80" : "text-muted-foreground")}>
                {model.handle.startsWith("@") ? model.handle : `@${model.handle}`}
              </p>
            ) : null}
          </div>
          <Link prefetch={false}
            href="/settings/profile"
            className={cn("press inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-[13px] font-bold", hasCover ? "bg-white/[0.12] text-white" : "bg-secondary text-foreground")}
          >
            编辑资料
          </Link>
        </div>
        {model.bio ? (
          <p className={cn("relative mt-2 break-words text-[13px] leading-5", hasCover ? "text-white/85" : "text-muted-foreground")}>{model.bio}</p>
        ) : null}
        <div className="relative mt-2">{renderStats(hasCover)}</div>
      </section>
    </div>
  );
  const ownerGrowth = model.owner ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border/50 py-1">
          <DesignationMarks types={model.designations} />
          {displayBadges.map((badge, index) => (
            <Link
              key={badge.id}
              prefetch={false}
              href={badge.href}
              data-testid={index === 0 ? "profile-main-badge" : undefined}
              aria-label={`查看徽章：${badge.name}`}
              className="inline-flex min-h-11 items-center"
            >
              <BadgeNameplate badge={badge} />
            </Link>
          ))}
          <Link prefetch={false}
            href={model.badgeBookHref}
            className="press inline-flex min-h-11 items-center rounded-full px-2 text-[12px] font-bold text-primary"
          >
            {displayBadges.length === 0
              ? "去获得第一枚徽章"
              : mainBadge
                ? "管理身份与成就"
                : "设置主徽章"}
          </Link>
        {model.growthStage ? (
          <p className="text-[12px] text-muted-foreground">
            成长阶段 <b className="text-primary">{model.growthStage}</b>
          </p>
        ) : null}
        </div>
  ) : null;

  return (
    <>
    <div
      className="min-w-0"
      data-testid="profile-page-view"
    >
      {model.owner ? ownerHero : (
      <section className="-mx-4 -mt-2 overflow-hidden bg-card sm:-mx-5">
        <header className="relative flex h-[52px] items-center border-b border-border/45 bg-background px-3 sm:px-4">
          <div className="flex w-11 shrink-0 justify-start">
            {!model.owner ? (
              <Button asChild variant="ghost" size="icon" className="size-10 rounded-full">
                <Link prefetch={false} href="/" aria-label="返回">
                  <ArrowLeft className="size-5" />
                </Link>
              </Button>
            ) : null}
          </div>
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-[15px] font-bold">{model.nickname}</p>
            <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
              {model.stats.find((item) => item.key === "posts")?.value ?? 0} 条发布
            </p>
          </div>
          <div className="flex w-11 shrink-0 justify-end">
            {model.owner ? (
              <Link prefetch={false}
                href="/settings"
                aria-label="进入设置"
                className="tap-feedback flex size-10 items-center justify-center rounded-full text-foreground"
              >
                <Settings className="size-[18px]" />
              </Link>
            ) : null}
          </div>
        </header>

        {hasCover ? <div className={cn("relative h-[156px]", coverClass)}>
          {model.coverUrl ? (
            <Image
              src={mediaImageSrc(model.coverUrl, "feed") ?? model.coverUrl}
              alt={`${model.nickname}的主页封面`}
              fill
              sizes="520px"
              className="object-cover"
            />
          ) : model.coverMediaId ? (
            <MediaImage
              assetId={model.coverMediaId}
              alt={`${model.nickname}的主页封面`}
              className="absolute inset-0 size-full"
            />
          ) : null}
        </div> : null}

        <div className="relative px-4 pb-3.5 sm:px-5">
          <div className="mx-auto max-w-[520px]">
            <div className={cn("flex flex-wrap items-end justify-between gap-3", hasCover ? "-mt-[44px]" : "pt-3")}>
              {model.avatarUrl ? (
                <Image
                  src={
                    mediaImageSrc(model.avatarUrl, "avatar_192") ??
                    model.avatarUrl
                  }
                  alt={`${model.nickname}的头像`}
                  width={192}
                  height={192}
                  decoding="async"
                  className={cn("shrink-0 rounded-full border-[4px] border-background object-cover", hasCover ? "size-[88px] shadow-md" : "size-16")}
                />
              ) : model.avatarMediaId ? (
                <MediaImage
                  assetId={model.avatarMediaId}
                  alt={`${model.nickname}的头像`}
                  className={cn("shrink-0 rounded-full border-[4px] border-background", hasCover ? "size-[88px] shadow-md" : "size-16")}
                />
              ) : (
                <div className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full border-[4px] border-background bg-secondary text-[26px] font-black text-primary", hasCover ? "size-[88px] shadow-md" : "size-16")}>
                  {model.initials}
                </div>
              )}
              <div className="mb-1 flex min-w-0 shrink-0 justify-end">
                {model.owner ? (
                  <Button asChild variant="outline" className="rounded-[12px] bg-background/90 px-3 py-1.5 text-[12px]">
                    <Link prefetch={false} href="/settings/profile">编辑资料</Link>
                  </Button>
                ) : (
                  profileActions
                )}
              </div>
            </div>

            <div className="mt-3 text-left">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="min-w-0 break-words text-[20px] font-bold leading-7 tracking-[-0.01em]">
                  {model.nickname}
                </h1>
                <IdentityMark
                  status={model.campusAccessStatus}
                  identity={model.identityMark}
                  variant="icon"
                />
                <MembershipMark
                  tier={model.membershipTier}
                  href={model.owner ? "/me/premium" : undefined}
                />
                <DesignationMarks types={model.designations} />
                {displayBadges.map((badge, index) => (
                  <Link
                    key={badge.id}
                    prefetch={false}
                    href={badge.href}
                    data-testid={index === 0 ? "profile-main-badge" : undefined}
                    aria-label={`查看徽章：${badge.name}`}
                  >
                    <BadgeNameplate badge={badge} />
                  </Link>
                ))}
              </div>
              {model.handle ? (
                <p className="mt-1 text-[12px] text-muted-foreground">
                  {model.handle.startsWith("@") ? model.handle : `@${model.handle}`}
                </p>
              ) : null}
              {model.bio ? (
                <p className="mt-1.5 max-w-[360px] text-[13px] leading-5 text-foreground/80">
                  {model.bio}
                </p>
              ) : null}
              {followsYou ? (
                <p
                  className="mt-2 inline-flex rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                  data-testid="relationship-hint"
                >
                  {followsYou}
                </p>
              ) : null}
              {model.summary.length || detailCount ? (
                <div className="mt-2.5">
                  {model.summary.length ? (
                    <div className="grid gap-1.5 text-[11px] text-muted-foreground">
                      {model.summary.slice(0, 3).map((item) => {
                        const Icon = item.key === "campus"
                          ? GraduationCap
                          : item.key === "hometown"
                            ? House
                            : MapPin;
                        return (
                          <p key={item.key} className="flex min-w-0 items-center gap-1.5">
                            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                            <span className="min-w-0 truncate">{item.value}</span>
                          </p>
                        );
                      })}
                    </div>
                  ) : null}
                  {detailCount ? (
                    <button
                      type="button"
                      className="tap-feedback mt-1 inline-flex min-h-11 items-center gap-1 rounded-[9px] pr-2 text-[11px] font-medium text-muted-foreground"
                      aria-haspopup="dialog"
                      onClick={() => setDetailsOpen(true)}
                    >
                      <ChevronDown className="size-3.5" />
                      更多资料（{detailCount}）
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div className="mt-2 flex min-h-7 flex-wrap items-center gap-1.5">
                <Link prefetch={false}
                  href={model.badgeBookHref}
                  className="tap-feedback inline-flex min-h-7 items-center rounded-[9px] px-2 text-[11px] font-semibold text-primary"
                >
                  {model.owner
                    ? mainBadge
                      ? "管理身份与成就"
                      : "设置主徽章"
                    : "查看徽章册"}
                </Link>
                {model.growthStage ? (
                  <span className="text-[11px] text-muted-foreground">
                    校园成长 · {model.growthStage}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <div className="px-4 pb-2 sm:px-5">
          <div className="mx-auto max-w-[520px]">
            {renderStats(false)}
          </div>
        </div>
      </section>
      )}

      {notice}

      {/* === 功能网格：owner only，统一中性色，紧凑分组 === */}
      {model.owner ? (
        <section className="rounded-[18px] bg-card p-1.5">
          <div className="grid grid-cols-2 gap-0.5">
            <Link prefetch={false}
              href="/creator-center"
              className="tap-feedback flex min-w-0 items-start gap-2.5 rounded-[13px] px-3 py-2.5 text-left transition hover:bg-secondary/50"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-primary/10 text-primary">
                <FilePenLine className="size-[17px]" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground">内容管理</span>
                <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">
                  发布、草稿与状态
                </span>
              </span>
            </Link>
            <Link prefetch={false}
              href="/me/tasks"
              className="tap-feedback flex min-w-0 items-start gap-2.5 rounded-[13px] px-3 py-2.5 text-left transition hover:bg-secondary/50"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-primary/10 text-primary">
                <ClipboardCheck className="size-[17px]" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground">任务中心</span>
                <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">
                  {model.taskCount
                    ? `${model.taskCount} 项协作待查看`
                    : "协作、接单与确认"}
                </span>
              </span>
            </Link>
            <Link prefetch={false}
              href="/activities"
              className="tap-feedback flex min-w-0 items-start gap-2.5 rounded-[13px] px-3 py-2.5 text-left transition hover:bg-secondary/50"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-primary/10 text-primary">
                <CalendarDays className="size-[17px]" />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-foreground">线下活动</span>
                <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">
                  报名中与我的报名
                </span>
              </span>
            </Link>
          {model.ownerMetrics?.length ? (
            <Link prefetch={false}
              href="/creator-center/analytics"
              className="tap-feedback mt-0.5 flex min-w-0 items-center gap-2.5 rounded-[13px] px-3 py-2.5 text-left transition hover:bg-secondary/50"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-primary/10 text-primary">
                <ChartNoAxesColumnIncreasing className="size-[17px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-foreground">
                  创作数据
                </span>
                <span className="mt-0.5 block truncate text-[11px] leading-4 text-muted-foreground">
                  {model.ownerMetrics
                    .slice(0, 3)
                    .map((metric) => `${metric.label} ${metric.value}`)
                    .join(" · ")}
                </span>
              </span>
            </Link>
          ) : null}
          {model.management ? (
            <Link prefetch={false}
              href="/manage"
              className="tap-feedback mt-0.5 flex min-w-0 items-center gap-2.5 rounded-[13px] px-3 py-2.5 text-left transition hover:bg-secondary/50"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-primary/10 text-primary">
                <BriefcaseBusiness className="size-[17px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-foreground">
                  管理我的圈子
                </span>
                <span className="mt-0.5 block text-[11px] leading-4 text-muted-foreground">
                  {model.management.description}
                </span>
              </span>
            </Link>
          ) : null}
          </div>
        </section>
      ) : null}

      {/* === 内容区：tabs 改微信风格底部 hairline 激活态 === */}
      <section>
        <div
          className="flex border-b border-border/60"
          data-testid="profile-primary-tabs"
          role="tablist"
          aria-label={model.owner ? "我的主页内容" : "用户主页内容"}
        >
          {primaryTabs
            .filter((tab) => model.owner || tab.key === "posts")
            .map((tab) => {
              const active = activeTab === tab.key;
              const label = !model.owner && tab.key === "posts" ? "TA 的发布" : tab.label;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={cn(
                    "tap-feedback relative min-h-11 min-w-0 flex-1 py-2 text-[13px] font-semibold transition",
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground/80",
                  )}
                  onClick={() => onTabChange(tab.key)}
                >
                  <span>{label}</span>
                  {model.owner && tab.key !== "posts" ? (
                    <span className="block text-[9px] font-medium text-muted-foreground">
                      仅自己可见
                    </span>
                  ) : null}
                  {active ? (
                    <span className="absolute inset-x-4 bottom-0 h-[2.5px] rounded-full bg-primary" />
                  ) : null}
                </button>
              );
            })}
        </div>

        {model.owner && activeTab === "collections" ? (
          <div className="pt-3">
            <Button asChild variant="outline" className="min-h-11 w-full rounded-[13px]">
              <Link prefetch={false} href="/me/collections"><Folder className="size-4" />整理收藏夹</Link>
            </Button>
          </div>
        ) : null}

        {activeTab === "posts" && filters?.length ? (
          <div className="pt-3" data-testid="profile-content-filters">
            <div className="-mx-1 grid grid-cols-4 gap-1.5 px-1 sm:flex sm:flex-wrap">
              {filters.map((filter) => {
                const active = activeFilter === filter.key;
                return (
                  <button
                    key={filter.key}
                    type="button"
                    className={cn(
                      "tap-feedback min-h-11 shrink-0 rounded-full px-3 text-[12px] font-semibold transition",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary/60 text-muted-foreground",
                    )}
                    onClick={() => onFilterChange?.(filter.key)}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {ownerGrowth}
        <div className="min-w-0 pb-8">{children}</div>
      </section>
    </div>
    <ProfileDetailsSheet
      open={detailsOpen}
      owner={model.owner}
      nickname={model.nickname}
      details={model.details ?? []}
      copiedDetail={copiedDetail}
      copyError={copyError}
      onClose={() => {
        setDetailsOpen(false);
        setCopyError("");
      }}
      onCopy={async (detail) => {
        try {
          await navigator.clipboard.writeText(detail.value);
          setCopyError("");
          setCopiedDetail(detail.key);
          window.setTimeout(() => setCopiedDetail(null), 1600);
        } catch {
          setCopiedDetail(null);
          setCopyError("复制失败，请长按账号手动复制。");
        }
      }}
    />
    </>
  );
}

const profileDetailSections: Array<{
  key: ProfileDisplaySection;
  title: string;
  description: string;
  icon: typeof GraduationCap;
}> = [
  {
    key: "campus",
    title: "校园资料",
    description: "学院、专业、年级与常用校区",
    icon: GraduationCap,
  },
  {
    key: "personal",
    title: "个性资料",
    description: "兴趣、语言与当前状态",
    icon: Sparkles,
  },
  {
    key: "contact",
    title: "联系资料",
    description: "校园地址与社交账号",
    icon: ContactRound,
  },
];

function ProfileDetailsSheet({
  open,
  owner,
  nickname,
  details,
  copiedDetail,
  copyError,
  onClose,
  onCopy,
}: {
  open: boolean;
  owner: boolean;
  nickname: string;
  details: ProfileDisplayField[];
  copiedDetail: string | null;
  copyError: string;
  onClose: () => void;
  onCopy: (detail: ProfileDisplayField) => Promise<void>;
}) {
  return (
    <MockSheet
      open={open}
      title="更多资料"
      description={owner ? "这里会标明每项资料的展示范围。" : `查看${nickname}愿意公开的资料。`}
      surface="solid"
      onClose={onClose}
    >
      <div className="grid gap-6" data-testid="profile-details-sheet">
        {profileDetailSections.map((section) => {
          const items = details.filter((detail) => detail.section === section.key);
          if (!items.length) return null;
          const Icon = section.icon;
          return (
            <section key={section.key} aria-labelledby={`profile-detail-${section.key}`}>
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-primary/10 text-primary">
                  <Icon className="size-[17px]" />
                </span>
                <div>
                  <h3 id={`profile-detail-${section.key}`} className="text-[14px] font-bold">
                    {section.title}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {section.description}
                  </p>
                </div>
              </div>
              {section.key === "contact" ? (
                <p className="mt-3 rounded-[12px] bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-900 dark:bg-amber-950/25 dark:text-amber-100">
                  联系方式仅用于主动联系。公开后可能被他人复制，请谨慎核对展示范围。
                </p>
              ) : null}
              <div className="mt-3 divide-y divide-border/60 border-y border-border/60">
                {items.map((detail) => (
                  <div key={detail.key} className="flex min-h-14 items-center gap-3 py-2.5">
                    <span className="w-[4.5rem] shrink-0 text-[11px] text-muted-foreground">
                      {detail.label}
                    </span>
                    <span className="min-w-0 flex-1 break-words text-[13px] font-medium text-foreground">
                      {detail.value}
                      {detail.hint ? (
                        <span className="mt-0.5 block text-[10px] font-normal leading-4 text-muted-foreground">
                          {detail.hint}
                        </span>
                      ) : null}
                    </span>
                    {detail.copyable ? (
                      <button
                        type="button"
                        className="tap-feedback grid size-11 shrink-0 place-items-center rounded-[12px] text-muted-foreground hover:bg-secondary"
                        aria-label={`复制${detail.label}`}
                        onClick={() => void onCopy(detail)}
                      >
                        {copiedDetail === detail.key ? (
                          <Check className="size-4 text-primary" />
                        ) : (
                          <Copy className="size-4" />
                        )}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        {copyError ? (
          <p role="status" className="text-xs text-destructive">
            {copyError}
          </p>
        ) : null}
      </div>
    </MockSheet>
  );
}
