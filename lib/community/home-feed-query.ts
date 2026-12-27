import type { FeedQuery, HomeContentFilter, HomeFeedMode } from "@/lib/community/types";

export const homeChannels: HomeFeedMode[] = ["最新", "推荐", "关注"];
export const homeContentFilters: HomeContentFilter[] = ["全部", "日常", "圈子", "搭子", "闲置", "互助", "失物", "技能", "树洞"];
export type HomeFeedSelection = Pick<FeedQuery, "mode" | "filter">;

export function parseHomeFeedSelection(mode: string | null | undefined, filter: string | null | undefined): HomeFeedSelection {
  return {
    mode: homeChannels.includes(mode as HomeFeedMode) ? mode as HomeFeedMode : "最新",
    filter: homeContentFilters.includes(filter as HomeContentFilter) ? filter as HomeContentFilter : "全部",
  };
}

// Server first page and subsequent API pages must select the same content.
export function feedRequestSelection(query: HomeFeedSelection) {
  const types = {
    日常: "daily", 圈子: "circle", 搭子: "buddy", 闲置: "market",
    跑腿: "errand", 互助: "errand", 失物: "lost", 技能: "skills", 树洞: "treehole",
  } as const;
  return {
    mode: query.mode === "推荐" ? "recommended" as const : query.mode === "关注" ? "following" as const : "latest" as const,
    type: query.filter === "全部" ? undefined : types[query.filter],
  };
}
