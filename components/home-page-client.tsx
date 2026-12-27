"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { apiRequest } from "@/lib/api-client";
import { PenLine, SlidersHorizontal } from "lucide-react";

import { CampusNowStrip } from "@/components/campus-now-strip";
import { ChannelTabs } from "@/components/channel-tabs";
import { FirstUseGuide } from "@/components/first-use-guide";
import { HomeFeedClient, type HomeContentFilter, type HomeFeedMode } from "@/components/home-feed-client";
import { MockSheet } from "@/components/mock-sheet";
import type {
  ContentFeedPage,
  ContentViewModel,
} from "@/lib/community/types";
import type { CampusNowItem } from "@/lib/campus-now";
import { cn } from "@/lib/utils";

import { homeChannels, homeContentFilters as contentFilters, parseHomeFeedSelection, type HomeFeedSelection } from "@/lib/community/home-feed-query";

export function HomePageClient({
  initialFeedPage,
  initialFeedSelection = { mode: "最新", filter: "全部" },
  initialCampusNow,
  initialFeatured,
}: {
  initialFeedPage?: ContentFeedPage;
  initialFeedSelection?: HomeFeedSelection;
  initialCampusNow?: CampusNowItem[];
  initialFeatured?: ContentViewModel;
}) {
  const searchParams = useSearchParams();
  const { mode: activeChannel, filter: activeFilter } = parseHomeFeedSelection(searchParams.get("feed"), searchParams.get("type"));
  const [filterOpen, setFilterOpen] = useState(false);
  const databaseBackend = useDatabaseBackend();
  const editorial = useQuery({
    queryKey: ["home-editorial", activeChannel],
    queryFn: () => apiRequest<ContentViewModel | null>(`/api/content-operations/home?mode=${activeChannel === "推荐" ? "recommended" : "latest"}`),
    initialData: activeChannel === initialFeedSelection.mode ? initialFeatured ?? null : undefined,
    enabled: databaseBackend && activeChannel !== "关注" && activeFilter === "全部",
    staleTime: 60_000,
  });
  function updateQuery(mode: HomeFeedMode, filter: HomeContentFilter) {
    const params = new URLSearchParams();
    if (mode !== "最新") params.set("feed", mode);
    if (filter !== "全部") params.set("type", filter);
    // Keep replace-history semantics without rerunning the RSC first-page query.
    // Next synchronizes useSearchParams, including browser back/forward.
    window.history.replaceState(null, "", params.size ? `/?${params.toString()}` : "/");
  }
  function selectFilter(filter: HomeContentFilter) {
    // History can update before the channel's route transition commits.
    const params = new URLSearchParams(window.location.search);
    const { mode } = parseHomeFeedSelection(params.get("feed"), params.get("type"));
    updateQuery(mode, filter);
    setFilterOpen(false);
  }

  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-3 lg:py-2">
      <ChannelTabs items={homeChannels} active={activeChannel} variant="underline" className="-mx-4 w-auto sm:-mx-5" onChange={(channel) => updateQuery(channel as HomeFeedMode, "全部")} />
      <div className="flex items-center gap-2">
        <Link href="/post/new?from=%2F" prefetch={false} className="press group flex min-h-11 flex-1 items-center gap-2.5 rounded-[12px] border border-border bg-card px-3.5 text-[15px] text-muted-foreground">
          <PenLine className="size-[18px] text-primary" strokeWidth={1.8} />
          <span className="min-w-0 flex-1 truncate">分享一件校园新鲜事……</span>
        </Link>
        <button type="button" aria-label={activeFilter === "全部" ? "筛选内容" : `当前筛选：${activeFilter}`} className={cn("press relative flex size-11 shrink-0 items-center justify-center rounded-[12px] border", activeFilter === "全部" ? "border-border bg-card text-foreground" : "border-primary bg-primary/10 text-primary")} onClick={() => setFilterOpen(true)}>
          <SlidersHorizontal className="size-[19px]" strokeWidth={1.8} />
          {activeFilter !== "全部" ? <span aria-hidden className="absolute -right-1.5 -top-1.5 size-3 rounded-full bg-primary shadow-[0_0_0_2px_hsl(var(--background))]" /> : null}
        </button>
      </div>
      <FirstUseGuide />
      <CampusNowStrip initialItems={initialCampusNow} />
      <HomeFeedClient
        initialPage={
          activeChannel === initialFeedSelection.mode && activeFilter === initialFeedSelection.filter
            ? initialFeedPage
            : undefined
        }
        featured={
          activeChannel !== "关注" && activeFilter === "全部" && !editorial.isError
            ? editorial.data ?? undefined
            : undefined
        }
        mode={activeChannel}
        filter={activeFilter}
      />
      <MockSheet open={filterOpen} title="筛选内容" description="频道决定排序，筛选决定你想看的内容类型。" onClose={() => setFilterOpen(false)}>
        <div className="grid grid-cols-3 gap-2">
          {contentFilters.map((filter) => (
            <button key={filter} type="button" aria-pressed={filter === activeFilter} className={cn("tap-feedback min-h-11 rounded-[12px] border px-2 text-sm font-semibold transition", filter === activeFilter ? "border-primary bg-primary text-primary-foreground" : "border-border/55 bg-card text-foreground/72")} onClick={() => selectFilter(filter)}>
              {filter}
            </button>
          ))}
        </div>
      </MockSheet>
    </div>
  );
}
