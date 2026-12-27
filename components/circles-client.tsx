"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { CircleHubView, type CircleDiscoverSort } from "@/components/circle-hub-view";
import { MobileShell } from "@/components/mobile-shell";
import { MockDialog } from "@/components/mock-dialog";
import { Button } from "@/components/ui/button";
import { useMockStore } from "@/hooks/use-mock-store";
import {
  FEATURE_CIRCLE_DEFINITIONS,
  type CircleHubItemViewModel,
  type CircleHubTab,
} from "@/lib/circle-hub";
import type { Circle } from "@/lib/mock-data";
import {
  getAllCircles,
  getAllFeedItems,
  isCircleOwner,
  isOfficialCircle,
} from "@/lib/mock-store";

function toCircleItem(
  circle: Circle,
  viewerId: string,
  joinedSlugs: Set<string>,
): CircleHubItemViewModel {
  const owner = isCircleOwner(circle, viewerId);
  const joined = joinedSlugs.has(circle.slug) || owner;
  const role = owner
    ? "owner"
    : circle.adminIds?.includes(viewerId)
      ? "admin"
      : joined
        ? "member"
        : null;
  return {
    id: circle.slug,
    slug: circle.slug,
    name: circle.name,
    description: circle.description,
    category: circle.category,
    featureType: circle.featureType,
    official: isOfficialCircle(circle),
    joined,
    owner,
    role,
    memberCount: circle.members,
    postCount: 0,
    activityLabel:
      circle.activeToday > 0
        ? `今天 ${circle.activeToday} 位同学活跃`
        : `${circle.members} 位成员`,
    accent: circle.accent,
    avatarMediaId: circle.avatarMediaId ?? null,
    avatarUrl: circle.avatarUrl ?? null,
  };
}

export function CirclesClient({
  circles: initialCircles,
}: {
  circles: Circle[];
  initialJoinedSlugs: string[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { state, joinCircle, leaveCircle } = useMockStore();
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [sortBy, setSortBy] = useState<CircleDiscoverSort>("activity");
  const [leaveTarget, setLeaveTarget] =
    useState<CircleHubItemViewModel | null>(null);
  const requested = searchParams.get("tab");
  const allCircles = useMemo(() => {
    const stored = getAllCircles(state);
    return stored.length ? stored : initialCircles;
  }, [initialCircles, state]);
  const joinedSlugs = useMemo(
    () => new Set(state.joinedCircleSlugs),
    [state.joinedCircleSlugs],
  );
  const ordinary = useMemo(
    () =>
      allCircles
        .filter(
          (circle) =>
            !isOfficialCircle(circle) &&
            circle.lifecycleStatus !== "archived",
        )
        .map((circle) =>
          toCircleItem(circle, state.profile.id, joinedSlugs),
        ),
    [allCircles, joinedSlugs, state.profile.id],
  );
  const feedItems = useMemo(() => getAllFeedItems(state), [state]);
  const features = useMemo<CircleHubItemViewModel[]>(
    () =>
      FEATURE_CIRCLE_DEFINITIONS.map((definition) => {
        const fallback = allCircles.find(
          (circle) => circle.featureType === definition.featureType,
        );
        const postCount = feedItems.filter(
          (item) => item.featureType === definition.featureType,
        ).length;
        return {
          ...definition,
          joined: true,
          owner: false,
          role: null,
          memberCount: fallback?.members ?? 0,
          postCount,
          activityLabel: postCount
            ? `${postCount} 条有效内容`
            : "等待同学发布第一条内容",
        };
      }),
    [allCircles, feedItems],
  );
  const owned = ordinary.filter((circle) => circle.owner);
  const joined = ordinary.filter(
    (circle) => circle.joined && !circle.owner,
  );
  const activeTab: CircleHubTab =
    requested === "features" ||
    requested === "mine" ||
    requested === "discover"
      ? requested
      : owned.length || joined.length
        ? "mine"
        : "discover";
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const circle of ordinary) {
      if (circle.category) set.add(circle.category);
    }
    return Array.from(set);
  }, [ordinary]);
  const discover = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = ordinary.filter((circle) => {
      const matchQuery =
        !needle ||
        circle.name.toLowerCase().includes(needle) ||
        circle.category.toLowerCase().includes(needle) ||
        circle.description.toLowerCase().includes(needle);
      const matchCategory =
        activeCategory === "all" || circle.category === activeCategory;
      return matchQuery && matchCategory;
    });
    const sorted = [...filtered];
    if (sortBy === "members") {
      sorted.sort((a, b) => b.memberCount - a.memberCount);
    } else if (sortBy === "posts") {
      sorted.sort((a, b) => b.postCount - a.postCount);
    } else {
      sorted.sort(
        (a, b) =>
          b.memberCount + b.postCount * 2 - (a.memberCount + a.postCount * 2),
      );
    }
    return sorted;
  }, [ordinary, query, activeCategory, sortBy]);

  function selectTab(tab: CircleHubTab) {
    router.replace(`/circles?tab=${tab}`, { scroll: false });
  }

  return (
    <MobileShell mainClassName="space-y-5">
      <CircleHubView
        activeTab={activeTab}
        onTabChange={selectTab}
        features={features}
        owned={owned}
        joined={joined}
        discover={discover}
        query={query}
        onQueryChange={setQuery}
        categories={categories}
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
        sortBy={sortBy}
        onSortChange={setSortBy}
        onJoin={(circle) => joinCircle(circle.slug)}
        onLeave={setLeaveTarget}
      />
      <MockDialog
        open={Boolean(leaveTarget)}
        title="退出圈子"
        description={
          leaveTarget
            ? `确认退出「${leaveTarget.name}」？对应圈子群聊也会同步退出。`
            : undefined
        }
        variant="confirm"
        onClose={() => setLeaveTarget(null)}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setLeaveTarget(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                if (leaveTarget) leaveCircle(leaveTarget.slug);
                setLeaveTarget(null);
              }}
            >
              确认退出
            </Button>
          </>
        }
      />
    </MobileShell>
  );
}
