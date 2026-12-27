"use client";

import Link from "next/link";
import {
  ChevronDown,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CircleAvatar } from "@/components/circle-avatar";
import type {
  CircleHubItemViewModel,
  CircleHubTab,
} from "@/lib/circle-hub";
import type { CircleFeatureType } from "@/lib/mock-data";
import { cn } from "@/lib/utils";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { isFeaturePublic, isPublishTypePublic } from "@/lib/platform-features";

const tabs: Array<{ key: CircleHubTab; label: string }> = [
  { key: "features", label: "功能" },
  { key: "mine", label: "我的" },
  { key: "discover", label: "发现" },
];

function circleHref(circle: CircleHubItemViewModel, tab: CircleHubTab) {
  const from = `/circles?tab=${tab}`;
  return `/circles/${circle.slug}?from=${encodeURIComponent(from)}`;
}

/** 功能圈卡片顶部的小物件：和大厅卡片的票根、价签、便签同一套语言 */
function FeatureObject({ type }: { type?: CircleFeatureType }) {
  if (type === "market") {
    return (
      <span className="obj-kraft-tag h-[38px] items-center pr-3 text-[15px] font-black" aria-hidden>闲置</span>
    );
  }
  if (type === "buddy") {
    return (
      <span className="obj-ticket h-[38px] w-[92px]" aria-hidden>
        <span className="obj-ticket-stub w-[52px] px-0 text-[13px]">搭子</span>
        <span className="obj-ticket-body p-0" />
      </span>
    );
  }
  if (type === "errand") {
    return (
      <span className="relative block h-[38px] w-16 rounded-[4px] bg-sun-soft" aria-hidden>
        <span className="absolute -top-1.5 left-[18px] h-2.5 w-7 -rotate-3 bg-sun/70" />
        <span className="absolute -bottom-1.5 -right-2 grid size-[26px] -rotate-12 place-items-center rounded-full border-2 border-kapok bg-card text-[9px] font-black text-kapok">帮</span>
      </span>
    );
  }
  if (type === "skills") {
    return (
      <span className="flex h-10 w-[66px] flex-col justify-center gap-1 rounded-[6px] border-[1.5px] border-[#CFC8EE] bg-card px-2 shadow-[3px_3px_0_#E8E4F7]" aria-hidden>
        <span className="h-1 w-[30px] rounded-sm bg-[#6B5BD2]" />
        <span className="h-[3px] w-11 rounded-sm bg-[#CFC8EE]" />
        <span className="h-[3px] w-6 rounded-sm bg-[#CFC8EE]" />
      </span>
    );
  }
  if (type === "lost") {
    return (
      <span className="relative flex h-10 w-16 flex-col justify-center gap-[5px] rounded-[6px] bg-[#EDF2F7] px-2 dark:bg-white/10" aria-hidden>
        <span className="h-0.5 bg-[#9DB3C8]" />
        <span className="h-0.5 bg-[#9DB3C8]" />
        <span className="absolute -right-3 -top-1.5 -rotate-12 rounded-[4px] border-2 border-kapok bg-card px-1 py-px text-[10px] font-black text-kapok">待认领</span>
      </span>
    );
  }
  if (type === "treehole") {
    return (
      <span className="letter-serif text-[15px] leading-6 text-letter-foreground/80" aria-hidden>说点<br />心里话</span>
    );
  }
  return <Sparkles className="size-6 text-primary" aria-hidden />;
}

function FeatureCard({ circle }: { circle: CircleHubItemViewModel }) {
  const letter = circle.featureType === "treehole";
  return (
    <Link
      href={circleHref(circle, "features")}
      className={cn(
        "press flex min-h-[150px] min-w-0 flex-col justify-between gap-3 rounded-[18px] p-3.5",
        letter ? "bg-letter text-letter-foreground" : "bg-card text-foreground",
      )}
    >
      <span className="flex h-11 items-center">
        <FeatureObject type={circle.featureType} />
      </span>
      <span className="min-w-0">
        <strong className="block text-[16px] font-bold">{circle.name}</strong>
        <span className={cn("mt-0.5 line-clamp-1 block text-[12px]", letter ? "text-letter-foreground/65" : "text-muted-foreground")}>
          {circle.description}
        </span>
        <span className={cn("mt-1 block text-[12px] font-bold", letter ? "text-sun" : "text-primary")}>
          {circle.activityLabel}
        </span>
      </span>
    </Link>
  );
}

function MiniCircleCard({
  circle,
  owned,
}: {
  circle: CircleHubItemViewModel;
  owned?: boolean;
}) {
  return (
    <Link
      href={circleHref(circle, "mine")}
      className="press min-w-0 rounded-[16px] bg-card p-2.5 text-center"
    >
      <CircleAvatar
        name={circle.name}
        avatarMediaId={circle.avatarMediaId}
        avatarUrl={circle.avatarUrl}
        className="mx-auto size-11"
      />
      <strong className="mt-2 block truncate text-xs font-bold">{circle.name}</strong>
      <span className="mt-1 block truncate text-[10px] text-muted-foreground">
        {owned ? "圈主" : circle.role === "admin" ? "管理员" : `${circle.memberCount} 位成员`}
      </span>
    </Link>
  );
}

function DiscoverRow({
  circle,
  onJoin,
  onLeave,
  pending,
}: {
  circle: CircleHubItemViewModel;
  onJoin?: (circle: CircleHubItemViewModel) => void;
  onLeave?: (circle: CircleHubItemViewModel) => void;
  pending?: boolean;
}) {
  return (
    <article className="flex min-w-0 items-center gap-3 rounded-[16px] bg-card px-3.5 py-3 last:mb-0">
      <Link
        href={circleHref(circle, "discover")}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <CircleAvatar
          name={circle.name}
          avatarMediaId={circle.avatarMediaId}
          avatarUrl={circle.avatarUrl}
          className="size-11"
        />
        <span className="min-w-0">
          <strong className="block truncate text-sm font-bold">{circle.name}</strong>
          <span className="mt-0.5 line-clamp-1 block text-xs text-muted-foreground">
            {circle.description}
          </span>
          <span className="mt-1 block text-[10px] text-muted-foreground">
            {circle.memberCount} 位成员 · {circle.postCount} 条内容
          </span>
        </span>
      </Link>
      {circle.owner ? (
        <span className="shrink-0 rounded-[12px] bg-[var(--tint-teal)] px-2.5 py-1 text-[10px] font-bold text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]">
          我创建的
        </span>
      ) : (
        <Button
          type="button"
          size="sm"
          variant={circle.joined ? "outline" : "default"}
          className={cn(
            "press min-h-11 shrink-0 rounded-[12px] px-4 text-sm font-bold",
          )}
          onClick={() => (circle.joined ? onLeave?.(circle) : onJoin?.(circle))}
          disabled={pending}
        >
          {pending ? "处理中…" : circle.joined ? "已加入" : "加入"}
        </Button>
      )}
    </article>
  );
}

export type CircleDiscoverSort = "activity" | "members" | "posts";

const sortOptions: Array<{ key: CircleDiscoverSort; label: string }> = [
  { key: "activity", label: "活跃" },
  { key: "members", label: "成员数" },
  { key: "posts", label: "内容数" },
];

export function CircleHubView({
  activeTab,
  onTabChange,
  features,
  owned,
  joined,
  discover,
  query,
  onQueryChange,
  categories,
  activeCategory,
  onCategoryChange,
  sortBy,
  onSortChange,
  onJoin,
  onLeave,
  loading,
  pendingSlug,
  errorMessage,
  onRetry,
}: {
  activeTab: CircleHubTab;
  onTabChange: (tab: CircleHubTab) => void;
  features: CircleHubItemViewModel[];
  owned: CircleHubItemViewModel[];
  joined: CircleHubItemViewModel[];
  discover: CircleHubItemViewModel[];
  query: string;
  onQueryChange: (value: string) => void;
  categories: string[];
  activeCategory: string;
  onCategoryChange: (category: string) => void;
  sortBy: CircleDiscoverSort;
  onSortChange: (sort: CircleDiscoverSort) => void;
  onJoin?: (circle: CircleHubItemViewModel) => void;
  onLeave?: (circle: CircleHubItemViewModel) => void;
  loading?: boolean;
  pendingSlug?: string;
  errorMessage?: string;
  onRetry?: () => void;
}) {
  const bootstrap = useAppBootstrap();
  const featureRollouts = bootstrap.data?.features;
  const circleCreationPublic = isFeaturePublic(
    featureRollouts,
    "circleCreation",
  );
  const publicFeatures = features.filter(
    (circle) =>
      !circle.featureType ||
      isPublishTypePublic(featureRollouts, circle.featureType),
  );
  return (
    <div
      className="mx-auto min-h-dvh w-full max-w-[520px] space-y-5"
      data-testid="circle-hub-view"
    >
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-black leading-tight">圈子</h1>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            用功能圈解决校园事项，也找到聊得来的同学。
          </p>
        </div>
        {activeTab !== "mine" && circleCreationPublic ? (
          <Button
            asChild
            size="icon"
            className="shrink-0 rounded-[13px]"
          >
            <Link href="/post/new?type=create-circle&from=circles" aria-label="创建圈子">
              <Plus className="size-5" />
            </Link>
          </Button>
        ) : null}
      </header>

      <nav
        className="grid grid-cols-3 rounded-[12px] bg-secondary p-[3px]"
        aria-label="圈子分区"
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            aria-current={activeTab === tab.key ? "page" : undefined}
            className={cn(
              "press h-[38px] min-w-0 rounded-[10px] text-[15px] font-bold transition-colors",
              activeTab === tab.key
                ? "bg-card text-foreground shadow-[0_1px_2px_rgba(23,32,29,.08)]"
                : "text-muted-foreground hover:text-foreground/80",
            )}
            onClick={() => onTabChange(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {errorMessage ? <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p>{errorMessage}</p>{onRetry ? <Button variant="outline" className="mt-2 min-h-11" onClick={onRetry}>重新加载圈子</Button> : null}</div> : null}
      {loading ? (
        <div className="grid grid-cols-2 gap-3" aria-label="正在加载圈子">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-40 animate-pulse rounded-[18px] border border-border/60 bg-card/65"
            />
          ))}
        </div>
      ) : activeTab === "features" ? (
        <section className="grid gap-3">
          <div>
            <h2 className="text-[16px] font-bold">校园功能圈</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              内容用于发现，建立协作后进入聊天继续处理。
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5" data-testid="feature-circle-grid">
            {publicFeatures.map((circle) => (
              <FeatureCard key={circle.slug} circle={circle} />
            ))}
          </div>
        </section>
      ) : activeTab === "mine" ? (
        <div className="grid gap-6">
          <section className="grid gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">我创建的</h2>
              <span className="text-xs text-muted-foreground">{owned.length} 个</span>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {owned.map((circle) => (
                <MiniCircleCard key={circle.slug} circle={circle} owned />
              ))}
              {circleCreationPublic ? <Link
                href="/post/new?type=create-circle&from=circles"
                className="tap-feedback flex min-h-[90px] flex-col items-center justify-center rounded-[16px] border border-dashed border-primary/35 bg-primary/5 text-center"
              >
                <Plus className="size-5 text-primary" />
                <span className="mt-1 text-[11px] font-semibold text-primary">
                  创建圈子
                </span>
              </Link> : null}
            </div>
          </section>
          <section className="grid gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold">我加入的</h2>
              <span className="text-xs text-muted-foreground">{joined.length} 个</span>
            </div>
            {joined.length ? (
              <div className="grid grid-cols-3 gap-2.5">
                {joined.map((circle) => (
                  <MiniCircleCard key={circle.slug} circle={circle} />
                ))}
              </div>
            ) : (
              <button
                type="button"
                className="press rounded-[16px] bg-card p-4 text-left text-sm text-foreground/75"
                onClick={() => onTabChange("discover")}
              >
                还没有加入用户圈。去发现感兴趣的圈子
                <ChevronDown className="ml-1 inline size-4 -rotate-90 text-primary" />
              </button>
            )}
          </section>
        </div>
      ) : (
        <section className="grid gap-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              aria-label="搜索圈子"
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="搜索圈子名称或分类"
              className="h-12 rounded-[14px] border-border bg-card pl-11 text-[15px]"
            />
          </label>
          {categories.length > 0 ? (
            <div
              className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5"
              role="tablist"
              aria-label="圈子分类筛选"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeCategory === "all"}
                onClick={() => onCategoryChange("all")}
                className={cn(
                  "press h-9 shrink-0 rounded-full px-3.5 text-[13px] font-bold transition-colors",
                  activeCategory === "all"
                    ? "bg-foreground text-background"
                    : "bg-card text-secondary-foreground",
                )}
              >
                全部
              </button>
              {categories.map((category) => (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === category}
                  onClick={() => onCategoryChange(category)}
                  className={cn(
                    "press h-9 shrink-0 rounded-full px-3.5 text-[13px] font-bold transition-colors",
                    activeCategory === category
                      ? "bg-foreground text-background"
                      : "bg-card text-secondary-foreground",
                  )}
                >
                  {category}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] text-muted-foreground">
              {discover.length} 个用户圈
            </span>
            <div
              role="tablist"
              aria-label="排序方式"
              className="flex items-center gap-0.5 rounded-full bg-secondary p-0.5"
            >
              {sortOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  role="tab"
                  aria-selected={sortBy === option.key}
                  onClick={() => onSortChange(option.key)}
                  className={cn(
                    "min-h-11 rounded-xl px-2.5 py-1 text-xs font-semibold transition",
                    sortBy === option.key
                      ? "bg-card text-foreground shadow-[0_1px_2px_rgba(23,32,29,.08)]"
                      : "text-muted-foreground hover:text-foreground/80",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-2.5">
            {discover.length ? (
              discover.map((circle) => (
                <DiscoverRow
                  key={circle.slug}
                  circle={circle}
                  onJoin={onJoin}
                  onLeave={onLeave}
                  pending={pendingSlug === circle.slug}
                />
              ))
            ) : (
              <div className="rounded-[16px] bg-card py-8 text-center text-sm text-muted-foreground">
                没有匹配的用户圈。
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
