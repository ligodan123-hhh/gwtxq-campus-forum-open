"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  BookOpenText,
  Building2,
  CircleDot,
  KeyRound,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  UsersRound,
} from "lucide-react";

import { MobileShell } from "@/components/mobile-shell";
import { IdentityMark } from "@/components/identity-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCommunitySearch } from "@/hooks/community/use-search";
import type {
  SearchResultType,
  SearchResultViewModel,
} from "@/lib/community/types";
import { safeNavigateBack } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { CircleAvatar } from "@/components/circle-avatar";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { isPublishTypePublic } from "@/lib/platform-features";

type SearchTab = "all" | SearchResultType;

const tabs: { key: SearchTab; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "post", label: "帖子" },
  { key: "user", label: "用户" },
  { key: "circle", label: "圈子" },
  { key: "place", label: "地点" },
  { key: "market", label: "二手" },
  { key: "buddy", label: "搭子" },
  { key: "lost", label: "失物" },
];

const hotKeywords = ["二手教材", "周末搭子", "二教", "校园卡", "英语口语", "临时借伞"];
const initialRecentKeywords = ["树洞", "失物招领", "PPT", "二教"];
const quickCategories: { label: string; query: string }[] = [
  { label: "找帖子", query: "校园日常" },
  { label: "找圈子", query: "英语口语" },
  { label: "找地点", query: "二教" },
  { label: "找同学", query: "林同学" },
  { label: "找闲置", query: "二手教材" },
  { label: "找失物", query: "校园卡" },
];

function resultTypeLabel(type: SearchResultType) {
  if (type === "post") return "帖子";
  if (type === "circle") return "圈子";
  if (type === "market") return "二手";
  if (type === "errand") return "即时互助";
  if (type === "skills") return "技能";
  if (type === "buddy") return "搭子";
  if (type === "lost") return "失物";
  if (type === "treehole") return "树洞";
  if (type === "place") return "校园地点";
  if (type === "action") return "功能直达";
  return "用户";
}

const actionIcons = {
  key: KeyRound,
  "badge-check": BadgeCheck,
  users: UsersRound,
  plus: Plus,
  shield: ShieldCheck,
  message: MessageCircle,
  circle: CircleDot,
  book: BookOpenText,
  award: Award,
} as const;

const emptyByTab: Record<SearchTab, { title: string; description: string; href: string; action: string }> = {
  all: {
    title: "没有找到相关内容",
    description: "换个关键词试试，或者去圈子里看看同学们正在聊什么。",
    href: "/circles",
    action: "去圈子看看",
  },
  post: {
    title: "没有找到相关帖子",
    description: "可以换个更具体的关键词，也可以先发一条动态。",
    href: "/post/new?from=%2Fsearch",
    action: "去发布",
  },
  user: {
    title: "没有找到这位同学",
    description: "试试昵称、姓氏或常见称呼。",
    href: "/search",
    action: "换个关键词",
  },
  circle: {
    title: "没有找到相关圈子",
    description: "去圈子广场看看，或者创建一个新的同学圈。",
    href: "/circles",
    action: "去圈子看看",
  },
  place: {
    title: "没有找到这个校园地点",
    description: "试试正式名称或已核实别名，例如“第二教学楼”或“二教”。",
    href: "/search",
    action: "换个关键词",
  },
  market: {
    title: "没有找到相关闲置",
    description: "教材、数码和生活用品可以先发出来流转。",
    href: "/post/new?type=market&from=%2Fsearch",
    action: "去出闲置",
  },
  errand: {
    title: "没有找到相关即时互助",
    description: "可以发起一条校内临时需求。",
    href: "/circles/errand",
    action: "去看看",
  },
  skills: {
    title: "没有找到相关技能服务",
    description: "换个技能关键词试试。",
    href: "/circles/skills",
    action: "去看看",
  },
  buddy: {
    title: "没有找到相关搭子",
    description: "饭搭子、自习搭子、运动搭子都可以先发起。",
    href: "/post/new?type=buddy&from=%2Fsearch",
    action: "去找搭子",
  },
  lost: {
    title: "没有找到相关失物",
    description: "可以去失物招领互助里看看线索。",
    href: "/circles/lost-found",
    action: "去看线索",
  },
  treehole: {
    title: "没有找到相关树洞",
    description: "可以换个关键词，或者匿名写下一句话。",
    href: "/post/new?type=treehole&from=%2Fsearch",
    action: "写树洞",
  },
  action: {
    title: "没有找到相关功能",
    description: "试试“学生认证”“改密码”“举报”或“隐私”等常用说法。",
    href: "/settings",
    action: "查看设置",
  },
};

function ResultCard({ item }: { item: SearchResultViewModel }) {
  const originKind =
    item.originKind ??
    (item.type === "user"
      ? "user"
      : item.type === "circle"
        ? "circle"
        : item.type === "post"
          ? "daily"
          : "feature");
  const OriginIcon =
    originKind === "action" && item.action
      ? actionIcons[item.action.icon as keyof typeof actionIcons] ?? Search
      : originKind === "organization"
      ? Building2
      : originKind === "place"
        ? MapPin
      : originKind === "circle"
        ? CircleDot
        : originKind === "feature"
          ? LayoutGrid
          : originKind === "user"
            ? UserRound
            : null;
  const accentClass =
    originKind === "action"
      ? "bg-primary/10 text-primary border border-primary/20"
      : originKind === "organization"
      ? "bg-[var(--tint-blue)] text-[#1f63ad] border border-[var(--tint-blue-border)]"
      : originKind === "place"
        ? "bg-[var(--tint-blue)] text-[#1f63ad] border border-[var(--tint-blue-border)]"
      : originKind === "circle"
        ? "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]"
        : originKind === "feature"
          ? "bg-[var(--tint-gold)] text-[#b8861f] border border-[var(--tint-gold-border)]"
          : "bg-[var(--tint-mint)] text-[#2e8f75] border border-[var(--tint-mint-border)]";

  return (
    <Link
      href={item.href}
      data-search-origin={originKind}
      className="tap-feedback accent-card block p-3.5 active:scale-[0.99]"
    >
      <div className="flex min-w-0 items-start gap-3">
        {item.type === "circle" ? (
          <CircleAvatar
            name={item.title}
            avatarUrl={item.avatarUrl}
            className="size-12 rounded-[14px]"
          />
        ) : item.originKind === "circle" && item.sourceName ? (
          <CircleAvatar
            name={item.sourceName}
            avatarUrl={item.sourceAvatarUrl}
            className="size-10 rounded-[12px]"
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <Badge
              className={cn(
                "shrink-0 gap-1 text-[11px]",
                accentClass,
              )}
            >
              {OriginIcon ? <OriginIcon className="size-3" /> : null}
              {originKind === "organization"
                ? "组织动态"
                : resultTypeLabel(item.type)}
            </Badge>
            <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">{item.badge}</span>
          </div>
          <div className="mt-2 flex min-w-0 items-center gap-1">
            <h2 className="line-clamp-2 text-[15px] font-bold leading-6">
              {item.title}
            </h2>
            {item.type === "user" ? (
              <IdentityMark
                status={item.identityStatus}
                identity={item.identityMark}
                variant="icon"
              />
            ) : null}
          </div>
          <p className="mt-0.5 line-clamp-2 text-[13px] leading-6 text-foreground/70">{item.subtitle}</p>
        </div>
        <span className="shrink-0 pt-1 text-xs font-bold text-primary">
          {item.action?.ctaLabel ?? "查看"}
        </span>
      </div>
    </Link>
  );
}

export function SearchClient() {
  const router = useRouter();
  const bootstrap = useAppBootstrap();
  const featureRollouts = bootstrap.data?.features;
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";
  const initialType = searchParams.get("type") as SearchTab | null;
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState<SearchTab>(
    initialType && tabs.some((tab) => tab.key === initialType) ? initialType : "all",
  );
  const [recentKeywords, setRecentKeywords] = useState(initialRecentKeywords);
  const visibleTabs = useMemo(
    () =>
      tabs.filter(
        (tab) =>
          !["market", "buddy"].includes(tab.key) ||
          isPublishTypePublic(featureRollouts, tab.key),
      ),
    [featureRollouts],
  );
  const visibleHotKeywords = useMemo(
    () =>
      hotKeywords.filter((item) =>
        item === "二手教材"
          ? isPublishTypePublic(featureRollouts, "market")
          : item === "周末搭子"
            ? isPublishTypePublic(featureRollouts, "buddy")
            : item === "临时借伞"
              ? isPublishTypePublic(featureRollouts, "errand")
              : true,
      ),
    [featureRollouts],
  );
  const visibleQuickCategories = useMemo(
    () =>
      quickCategories.filter(
        (item) =>
          item.label !== "找闲置" ||
          isPublishTypePublic(featureRollouts, "market"),
      ),
    [featureRollouts],
  );
  const deferredQuery = useDeferredValue(query.trim());
  const search = useCommunitySearch({
    query: deferredQuery,
    type: active,
    limit: 30,
  });
  const visibleResults = search.items;
  const empty = emptyByTab[active] ?? emptyByTab.all;

  useEffect(() => {
    const routeQuery = searchParams.get("q") ?? "";
    const routeType = searchParams.get("type") as SearchTab | null;
    setQuery(routeQuery);
    setActive(routeType && tabs.some((tab) => tab.key === routeType) ? routeType : "all");
  }, [searchParams]);

  useEffect(() => {
    if (
      bootstrap.data &&
      ["market", "buddy"].includes(active) &&
      !isPublishTypePublic(featureRollouts, active)
    )
      setActive("all");
  }, [active, bootstrap.data, featureRollouts]);

  function rememberKeyword(keyword: string) {
    const next = keyword.trim();
    if (!next) return;
    setRecentKeywords((current) => [next, ...current.filter((item) => item !== next)].slice(0, 5));
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = query.trim();
    rememberKeyword(next);
    router.replace(next
      ? `/search?q=${encodeURIComponent(next)}${active === "all" ? "" : `&type=${active}`}`
      : "/search");
  }

  function useKeyword(keyword: string) {
    setQuery(keyword);
    setActive("all");
    rememberKeyword(keyword);
    router.replace(`/search?q=${encodeURIComponent(keyword)}`);
  }

  function selectTab(tab: SearchTab) {
    setActive(tab);
    const next = query.trim();
    router.replace(next
      ? `/search?q=${encodeURIComponent(next)}${tab === "all" ? "" : `&type=${tab}`}`
      : tab === "all" ? "/search" : `/search?type=${tab}`);
  }

  return (
    <MobileShell>
      <div className="mx-auto grid w-full max-w-[520px] gap-4 px-4 pb-28 pt-4">
        <header className="sticky top-0 z-20 -mx-4 flex h-16 items-center gap-2 border-b border-border/60 bg-background px-4 sm:-mx-5 sm:px-5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="press size-11 shrink-0 rounded-full text-foreground hover:bg-secondary hover:text-primary"
            aria-label="返回上一页"
            onClick={() => safeNavigateBack(router, "/")}
          >
            <ArrowLeft className="size-[18px]" />
          </Button>
          <form className="relative min-w-0 flex-1" onSubmit={submitSearch}>
            <Search className="pointer-events-none absolute left-4 top-1/2 z-10 size-[18px] -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              className="h-12 rounded-full border border-border/60 bg-card pl-11 text-[15px] shadow-none focus-visible:ring-primary/25"
              placeholder="搜内容、地点、同学或网站功能"
              autoFocus
              onChange={(event) => setQuery(event.target.value)}
            />
          </form>
        </header>

        <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
              {visibleTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active === tab.key}
                  className={cn(
                    "chip-a shrink-0",
                    active === tab.key && "chip-a-active",
                  )}
                  onClick={() => selectTab(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
        </div>

        <section className="rounded-[20px] border border-border/60 bg-card p-4">
          <p className="text-[15px] font-bold text-foreground">{query.trim() ? `搜索「${query.trim()}」` : "全站搜索"}</p>
          <p className="mt-1.5 text-[13px] leading-6 text-foreground/70">
            找内容、圈子、地点和同学，也可以直接搜索“学生认证”“改密码”等功能。
          </p>
        </section>

        {query.trim() ? (
          search.isLoading ? (
            <section className="grid gap-3" aria-label="正在搜索">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="accent-card h-28 animate-pulse"
                />
              ))}
            </section>
          ) : search.isError ? (
            <section className="accent-card p-5 text-center">
              <p className="text-[17px] font-black">暂时无法完成搜索</p>
              <p className="mt-2 text-[13px] leading-6 text-foreground/70">
                网络可能有些慢，请稍后再试。
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-4 rounded-full shadow-glowA"
                onClick={() => void search.refetch()}
              >
                重新搜索
              </Button>
            </section>
          ) : visibleResults.length > 0 ? (
            <section className="grid gap-3">
              {visibleResults.map((item) => (
                <ResultCard key={`${item.type}-${item.id}`} item={item} />
              ))}
              {search.hasNextPage ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-12 rounded-[18px] border-border/45 bg-card/80 shadow-cardA"
                  disabled={search.isFetchingNextPage}
                  onClick={() => void search.fetchNextPage()}
                >
                  {search.isFetchingNextPage ? "正在加载" : "加载更多"}
                </Button>
              ) : null}
            </section>
          ) : (
            <section className="accent-card p-5 text-center">
              <Search className="mx-auto size-10 text-muted-foreground" />
              <p className="mt-3 text-[17px] font-black">{empty.title}</p>
              <p className="mt-2 text-[13px] leading-6 text-foreground/70">
                {empty.description}
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <Button asChild size="sm" className="rounded-full shadow-glowA">
                  <Link href={empty.href}>{empty.action}</Link>
                </Button>
              </div>
            </section>
          )
        ) : (
          <div className="grid gap-5">
            <section className="grid gap-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[15px] font-bold">热门搜索</h2>
                <span className="text-[11px] text-muted-foreground">大家常搜</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {visibleHotKeywords.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="press min-h-11 shrink-0 rounded-full border border-border/60 bg-card px-3.5 text-sm font-medium text-foreground"
                    onClick={() => useKeyword(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </section>

            <section className="grid gap-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[15px] font-bold">最近搜索</h2>
                {recentKeywords.length > 0 ? (
                  <button
                    type="button"
                    className="press min-h-11 rounded-full px-3 text-xs font-bold text-muted-foreground hover:bg-secondary/60"
                    onClick={() => setRecentKeywords([])}
                  >
                    清空
                  </button>
                ) : null}
              </div>
              {recentKeywords.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {recentKeywords.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className="press min-h-11 shrink-0 rounded-full border border-border/60 bg-card px-3.5 text-sm font-medium text-foreground"
                      onClick={() => useKeyword(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-[18px] border border-dashed border-border bg-card p-4 text-[13px] text-muted-foreground">
                  暂时没有最近搜索。
                </p>
              )}
            </section>

            <section className="rounded-[20px] border border-border/60 bg-card p-4">
              <h2 className="text-[15px] font-bold">快捷查找</h2>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {visibleQuickCategories.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className="press min-h-12 rounded-[14px] border border-primary/15 bg-primary/10 px-2 text-xs font-bold text-primary"
                    onClick={() => useKeyword(item.query)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </MobileShell>
  );
}
