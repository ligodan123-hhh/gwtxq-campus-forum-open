"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  LoaderCircle,
  UserPlus,
  Users,
} from "lucide-react";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { Button } from "@/components/ui/button";
import { useMockStore } from "@/hooks/use-mock-store";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { circles, getAllUsers, homeFeed, profiles } from "@/lib/mock-data";
import type {
  NetworkRecommendation,
  NetworkRecommendations,
  NetworkReasonKey,
} from "@/lib/network";
import type { MockStoreState } from "@/lib/mock-store";
import { cn } from "@/lib/utils";

type MockNetworkCandidate = {
  profile: (typeof profiles)[number];
  campusVerified: boolean;
  followingIds: string[];
  blockedUserIds: string[];
};

function buildMockNetworkRecommendations(
  state: MockStoreState,
): NetworkRecommendations {
  const users = getAllUsers();
  const candidates = new Map<string, MockNetworkCandidate>();
  for (const user of users) {
    candidates.set(user.id, {
      profile: user.profile,
      campusVerified: user.campusAccessStatus === "approved",
      followingIds: state.viewerStateByUser[user.id]?.followingIds ?? [],
      blockedUserIds: state.viewerStateByUser[user.id]?.blockedUserIds ?? [],
    });
  }
  for (const profile of profiles) {
    if (candidates.has(profile.id)) continue;
    const viewer = state.viewerStateByUser[profile.id];
    candidates.set(profile.id, {
      profile,
      campusVerified: profile.verified,
      followingIds: viewer?.followingIds ?? [],
      blockedUserIds: viewer?.blockedUserIds ?? [],
    });
  }

  const followingIds = new Set(state.followingIds);
  const blockedIds = new Set(state.blockedUserIds);
  const viewerId = state.profile.id;
  const isExcluded = (id: string) =>
    id === viewerId ||
    followingIds.has(id) ||
    blockedIds.has(id) ||
    candidates.get(id)?.blockedUserIds.includes(viewerId) === true;
  const toRecommendation = (
    candidate: MockNetworkCandidate,
    meta: Pick<NetworkRecommendation, "reason" | "reasonKey" | "metric">,
  ): NetworkRecommendation => ({
    userId: candidate.profile.id,
    handle: candidate.profile.handle.replace(/^@/, ""),
    nickname: candidate.profile.nickname,
    initials: candidate.profile.initials,
    bio: candidate.profile.bio,
    college: candidate.profile.college,
    major: candidate.profile.major ?? null,
    year: candidate.profile.year,
    campusVerified: candidate.campusVerified,
    reason: meta.reason,
    reasonKey: meta.reasonKey,
    metric: meta.metric,
    stats: {
      posts: candidate.profile.stats.posts,
      followers: candidate.profile.followerCount,
    },
    viewer: { following: false },
  });

  const mutualCounts = new Map<string, number>();
  for (const followedId of followingIds) {
    for (const candidateId of candidates.get(followedId)?.followingIds ?? []) {
      if (isExcluded(candidateId)) continue;
      mutualCounts.set(candidateId, (mutualCounts.get(candidateId) ?? 0) + 1);
    }
  }
  const mutual = [...mutualCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .flatMap(([id, count]) => {
      const candidate = candidates.get(id);
      return candidate
        ? [
            toRecommendation(candidate, {
              reasonKey: "mutual",
              reason: `你们有 ${count} 位共同关注`,
              metric: count,
            }),
          ]
        : [];
    });

  const circleSlugs = new Set(state.joinedCircleSlugs);
  const circle = [...candidates.entries()]
    .filter(([id, candidate]) =>
      !isExcluded(id) &&
      candidate.profile.joinedCircleSlugs.some((slug) => circleSlugs.has(slug)),
    )
    .slice(0, 10)
    .flatMap(([id, candidate]) => {
      const commonSlug = candidate.profile.joinedCircleSlugs.find((slug) => circleSlugs.has(slug));
      if (!commonSlug) return [];
      return [
        toRecommendation(candidate, {
          reasonKey: "circle",
          reason: `同在「${circles.find((circle) => circle.slug === commonSlug)?.name ?? "校园圈子"}」`,
          metric: 1,
        }),
      ];
    });

  const alreadyShown = new Set([
    ...mutual.map((item) => item.userId),
    ...circle.map((item) => item.userId),
  ]);
  const activeIds: string[] = [];
  for (const item of [...state.myPosts, ...state.functionPosts, ...homeFeed]) {
    if (isExcluded(item.authorId) || alreadyShown.has(item.authorId)) continue;
    if (activeIds.includes(item.authorId)) continue;
    activeIds.push(item.authorId);
    if (activeIds.length >= 10) break;
  }
  const active = activeIds.flatMap((id) => {
    const candidate = candidates.get(id);
    return candidate
      ? [
          toRecommendation(candidate, {
            reasonKey: "active",
            reason: "最近活跃",
            metric: 0,
          }),
        ]
      : [];
  });

  return {
    mutual,
    circle,
    active,
    followingCount: followingIds.size,
  };
}

const REASON_LABELS: Record<NetworkReasonKey, { title: string; hint: string }> = {
  mutual: { title: "可能认识", hint: "和你有共同关注的人" },
  circle: { title: "同圈子同学", hint: "和你在一个圈子的人" },
  active: { title: "活跃同学", hint: "最近发布过内容的人" },
};

function Avatar({
  initials,
  verified,
}: {
  initials: string;
  verified: boolean;
}) {
  return (
    <div className="relative shrink-0">
      <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-[15px] font-bold text-primary">
        {initials.slice(0, 2)}
      </div>
      {verified ? (
        <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-card text-sunrise-payment">
          <BadgeCheck className="size-3.5" />
        </span>
      ) : null}
    </div>
  );
}

function RecommendationCard({
  item,
  followed,
  pending,
  onFollow,
}: {
  item: NetworkRecommendation;
  followed: boolean;
  pending: boolean;
  onFollow: (id: string) => void;
}) {
  return (
    <article className="accent-card flex items-center gap-3 p-3.5">
      <Link href={`/profile/${item.userId}`} className="shrink-0" aria-label={item.nickname}>
        <Avatar initials={item.initials} verified={item.campusVerified} />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/profile/${item.userId}`} className="block">
          <p className="truncate text-[15px] font-bold text-foreground">
            {item.nickname}
          </p>
          <p className="truncate text-[12px] text-foreground/55">
            @{item.handle}
          </p>
        </Link>
        <p className="mt-1 truncate text-[12px] font-medium text-primary">
          {item.reason}
        </p>
        <p className="mt-0.5 text-[11px] text-foreground/45">
          {item.stats.posts} 条发布 · {item.stats.followers} 位粉丝
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant={followed ? "outline" : "default"}
        disabled={followed || pending}
        onClick={() => onFollow(item.userId)}
        className={cn(
          "min-h-11 shrink-0 rounded-[12px] px-3.5 text-[13px] font-bold",
          followed && "text-muted-foreground",
        )}
      >
        {pending ? (
          <LoaderCircle className="size-3.5 animate-spin" />
        ) : followed ? (
          <>
            <Check className="size-3.5" />
            已关注
          </>
        ) : (
          <>
            <UserPlus className="size-3.5" />
            关注
          </>
        )}
      </Button>
    </article>
  );
}

function RecommendationGroup({
  title,
  hint,
  items,
  followedIds,
  pendingId,
  onFollow,
}: {
  title: string;
  hint: string;
  items: NetworkRecommendation[];
  followedIds: Set<string>;
  pendingId: string | null;
  onFollow: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <section className="grid gap-3">
      <div className="flex items-baseline justify-between px-1">
        <div className="min-w-0">
          <h2 className="text-[15px] font-extrabold tracking-tight text-foreground">
            {title}
          </h2>
          <p className="text-[12px] text-foreground/55">{hint}</p>
        </div>
        <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">
          {items.length} 人
        </span>
      </div>
      <div className="grid gap-2.5">
        {items.map((item) => (
          <RecommendationCard
            key={`${item.userId}-${item.reasonKey}`}
            item={item}
            followed={followedIds.has(item.userId)}
            pending={pendingId === item.userId}
            onFollow={onFollow}
          />
        ))}
      </div>
    </section>
  );
}

export function NetworkPageClient() {
  const databaseBackend = useDatabaseBackend();
  const mockStore = useMockStore();
  const queryClient = useQueryClient();
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const mockData = useMemo(
    () => buildMockNetworkRecommendations(mockStore.state),
    [mockStore.state],
  );
  const query = useQuery({
    queryKey: ["network", "recommendations", databaseBackend ? "api" : "mock"],
    queryFn: () =>
      databaseBackend
        ? apiRequest<NetworkRecommendations>("/api/network/recommendations")
        : Promise.resolve(mockData),
    enabled: databaseBackend || mockStore.ready,
    staleTime: 30_000,
  });

  const follow = useMutation({
    mutationFn: async (userId: string) => {
      if (!databaseBackend) {
        mockStore.toggleFollow(userId);
        return { ok: true };
      }
      return apiRequest(`/api/profiles/${userId}/follow`, { method: "POST" });
    },
    onSuccess: (_, userId) => {
      setFollowedIds((current) => new Set(current).add(userId));
      if (databaseBackend) {
        void queryClient.invalidateQueries({
          queryKey: ["network", "recommendations"],
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });

  const data = query.data;
  const pendingId = follow.isPending ? follow.variables ?? null : null;
  const empty = data
    ? !data.mutual.length && !data.circle.length && !data.active.length
    : false;

  return (
    <div className="mx-auto min-h-screen max-w-[520px] space-y-5 px-4 pb-[calc(env(safe-area-inset-bottom)+7rem)] pt-4">
      <header className="frosted-nav sticky top-0 -mx-4 mb-1 border-b border-border/45 bg-background/85 px-4 pb-4 pt-4 backdrop-blur-md">
        <div className="flex items-start gap-3">
          <Button
            asChild
            variant="ghost"
            size="icon"
            aria-label="返回"
            className="size-10 shrink-0 rounded-[14px] border border-border/45 bg-card/70 shadow-cardA"
          >
            <Link href="/me">
              <ArrowLeft className="size-[18px]" />
            </Link>
          </Button>
          <div className="min-w-0 flex-1 pt-0.5">
            <h1 className="text-[20px] font-extrabold leading-tight tracking-[-0.01em] text-foreground">
              人脉
            </h1>
            <p className="mt-1 text-[13px] leading-5 text-foreground/65">
              认识更多同学，扩展你的校园人脉圈
            </p>
          </div>
        </div>
      </header>

      {query.isLoading ? (
        <div className="grid gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="accent-card flex items-center gap-3 p-3.5"
            >
              <div className="size-12 shrink-0 animate-pulse rounded-full bg-secondary/70" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-1/3 animate-pulse rounded-full bg-secondary/70" />
                <div className="h-3 w-1/2 animate-pulse rounded-full bg-secondary/60" />
              </div>
              <div className="h-8 w-16 animate-pulse rounded-[12px] bg-secondary/70" />
            </div>
          ))}
        </div>
      ) : null}

      {query.error ? (
        <div className="accent-card p-5 text-center">
          <p className="text-sm font-semibold text-destructive">
            {query.error instanceof ApiClientError
              ? query.error.message
              : "加载失败，请稍后重试"}
          </p>
          <Button
            variant="outline"
            className="mt-3 rounded-[12px]"
            onClick={() => void query.refetch()}
          >
            重新加载
          </Button>
        </div>
      ) : null}

      {empty ? (
        <div className="accent-card grid place-items-center gap-3 px-6 py-12 text-center">
          <div className="flex size-16 items-center justify-center rounded-[22px] border border-border/45 bg-secondary/60 text-muted-foreground">
            <Users className="size-7" />
          </div>
          <div>
            <p className="text-[15px] font-bold text-foreground/80">
              暂时没有推荐的同学
            </p>
            <p className="mt-1 text-[13px] leading-6 text-foreground/55">
              多发布内容、加入圈子或关注更多同学，推荐会更丰富。
            </p>
          </div>
          <Button asChild className="mt-1 rounded-[14px]">
            <Link href="/circles">去逛逛圈子</Link>
          </Button>
        </div>
      ) : null}

      {data ? (
        <>
          <RecommendationGroup
            title={REASON_LABELS.mutual.title}
            hint={REASON_LABELS.mutual.hint}
            items={data.mutual}
            followedIds={followedIds}
            pendingId={pendingId}
            onFollow={(id) => void follow.mutate(id)}
          />
          <RecommendationGroup
            title={REASON_LABELS.circle.title}
            hint={REASON_LABELS.circle.hint}
            items={data.circle}
            followedIds={followedIds}
            pendingId={pendingId}
            onFollow={(id) => void follow.mutate(id)}
          />
          <RecommendationGroup
            title={REASON_LABELS.active.title}
            hint={REASON_LABELS.active.hint}
            items={data.active}
            followedIds={followedIds}
            pendingId={pendingId}
            onFollow={(id) => void follow.mutate(id)}
          />
        </>
      ) : null}

      {follow.isError ? (
        <p className="rounded-[12px] bg-destructive/10 px-3 py-2 text-[12px] font-semibold text-destructive">
          {follow.error instanceof ApiClientError
            ? follow.error.message
            : "关注失败，请重试"}
        </p>
      ) : null}
    </div>
  );
}
