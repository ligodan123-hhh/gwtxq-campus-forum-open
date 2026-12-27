"use client";

import { useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, Pin } from "lucide-react";
import { ServerContentCard } from "@/components/server-content-card";
import { UserAvatarLink } from "@/components/user-avatar-link";
import { Button } from "@/components/ui/button";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { ServerFeedItem } from "@/lib/community/types";
import { circleMemberAccessGuard, circlePinnedPostIds, isCircleMemberAccessRevoked, mergeCircleMemberPages, mergeCirclePostPages } from "@/components/server-circle-pagination";

export type CircleStreamMember = {
  userId: string;
  role: "owner" | "admin" | "member";
  joinedAt: string;
  nickname: string;
  initials: string;
  avatarMediaId?: string | null;
};

type PostPage = { items: ServerFeedItem[]; pinnedItems: ServerFeedItem[]; pinnedPostIds: string[]; nextCursor: string | null };
type MemberPage = { items: CircleStreamMember[]; nextCursor: string | null };

function pageUrl(slug: string, resource: "posts" | "members", cursor: string | null) {
  const params = new URLSearchParams({ limit: "20" });
  if (cursor) params.set("cursor", cursor);
  return `/api/circles/${encodeURIComponent(slug)}/${resource}?${params}`;
}

function StreamError({ message, pending, onRetry }: { message: string; pending: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/25 bg-destructive/5 p-3">
      <p className="min-w-0 flex-1 text-sm leading-6">{message}</p>
      <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={onRetry}>
        {pending ? "正在重试…" : "重试加载"}
      </Button>
    </div>
  );
}

export function ServerCirclePosts({ slug, active, canPublish, onLike, onSave }: {
  slug: string; active: boolean; canPublish: boolean;
  onLike: (id: string) => void; onSave: (id: string) => void;
}) {
  const posts = useInfiniteQuery({
    queryKey: ["circle", slug, "posts"],
    queryFn: ({ pageParam, signal }) => apiRequest<PostPage>(pageUrl(slug, "posts", pageParam), { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: last => last.nextCursor ?? undefined,
    retry: 1,
  });
  const pages = posts.data?.pages ?? [];
  const items = mergeCirclePostPages(pages);
  const pinned = circlePinnedPostIds(pages);
  return (
    <section className="grid gap-3 px-4" aria-label="圈子动态" data-testid="circle-post-stream" aria-busy={posts.isFetching}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{active ? "最新动态" : "历史动态"} · 已加载 {items.length} 条</p>
        <Button type="button" variant="ghost" className="min-h-11 shrink-0 text-xs" disabled={posts.isFetching} onClick={() => void posts.refetch()}>刷新动态</Button>
      </div>
      {posts.isPending ? <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />正在加载圈子内容…</p> : null}
      {posts.isError ? <StreamError
        message={!posts.data ? "内容加载失败，请重试。" : posts.isFetchNextPageError ? "后续内容加载失败，已加载内容仍保留。" : "动态刷新失败，已加载内容仍保留。"}
        pending={posts.isFetching}
        onRetry={() => { if (posts.isFetchNextPageError) void posts.fetchNextPage(); else void posts.refetch(); }}
      /> : null}
      {items.map(item => (
        <div key={item.id} data-testid="circle-post-item" data-post-id={item.id}>
          {pinned.includes(item.id) ? <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-primary"><Pin className="size-3.5" />圈子置顶</p> : null}
          <ServerContentCard item={item} onLike={() => onLike(item.id)} onSave={() => onSave(item.id)} />
        </div>
      ))}
      {posts.data && !items.length && !posts.isError ? <div className="py-10 text-center">
        <p className="font-semibold">圈子里还没有公开内容</p>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{!active ? "这个圈子已关闭，保留可查看的历史记录。" : canPublish ? "发布第一条内容，和同学们打开话题。" : "加入圈子后，可以发布内容和同学们交流。"}</p>
      </div> : null}
      {posts.hasNextPage && !posts.isFetchNextPageError ? <Button type="button" variant="outline" className="min-h-11" disabled={posts.isFetching} onClick={() => void posts.fetchNextPage()}>{posts.isFetchingNextPage ? "正在加载…" : "加载更多内容"}</Button> : null}
      {posts.data && items.length > 0 && !posts.hasNextPage ? <p className="py-3 text-center text-xs text-muted-foreground">已展示全部可见内容</p> : null}
    </section>
  );
}

export function ServerCircleMembers({ slug, preview, total, canRead, active, onManage }: {
  slug: string; preview: CircleStreamMember[]; total: number; canRead: boolean; active: boolean; onManage?: () => void;
}) {
  const queryClient = useQueryClient();
  const guard = circleMemberAccessGuard(queryClient, slug);
  const clearedRevocation = useRef(0);
  const [rechecking, setRechecking] = useState(false);
  const members = useInfiniteQuery({
    queryKey: ["circle", slug, "members"],
    queryFn: async ({ pageParam, signal }) => {
      try {
        const page = await apiRequest<MemberPage>(pageUrl(slug, "members", pageParam), { signal });
        if (!guard.acceptMembers()) throw new ApiClientError(403, "member_access_unverified", "成员访问权限需要重新验证。");
        return page;
      } catch (error) {
        if (error instanceof ApiClientError) guard.revoke(error.status);
        throw error;
      }
    },
    initialPageParam: null as string | null,
    getNextPageParam: last => last.nextCursor ?? undefined,
    enabled: canRead && (!guard.revoked || guard.recoveryAllowed),
    retry: (failureCount, error) => !(error instanceof ApiClientError && isCircleMemberAccessRevoked(error.status)) && failureCount < 1,
  });
  const accessChanged = guard.revoked;
  const revocationVersion = guard.revocationVersion;
  useEffect(() => {
    if (!accessChanged || clearedRevocation.current >= revocationVersion) return;
    clearedRevocation.current = revocationVersion;
    void queryClient.cancelQueries({ queryKey: ["circle", slug, "members"] }).then(() => {
      queryClient.removeQueries({ queryKey: ["circle", slug, "members"] });
      return queryClient.invalidateQueries({ queryKey: ["circle", slug], exact: true });
    });
  }, [accessChanged, revocationVersion, queryClient, slug]);

  async function retryMembers() {
    if (!guard.revoked) {
      if (members.isFetchNextPageError) await members.fetchNextPage(); else await members.refetch();
      return;
    }
    setRechecking(true);
    guard.recoveryAllowed = false;
    try {
      const summary = await queryClient.fetchQuery({
        queryKey: ["circle", slug],
        queryFn: ({ signal }) => apiRequest<{ lifecycleStatus: string; viewer: { joined: boolean } }>(`/api/circles/${encodeURIComponent(slug)}?view=summary`, { signal }),
        staleTime: 0,
        retry: 1,
      });
      if (guard.verifySummary(summary)) await members.refetch();
    } catch {
      // A failed verification keeps the denial and the finite preview.
    } finally {
      setRechecking(false);
    }
  }
  const showFullMembers = canRead && !accessChanged;
  // Never render a previous private page when membership or lifecycle changes.
  const items = showFullMembers ? mergeCircleMemberPages(members.data?.pages ?? []) : preview;
  return (
    <section className="grid gap-2 px-4" aria-label="圈子成员" data-testid="circle-member-stream" aria-busy={canRead && members.isFetching}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs leading-6 text-muted-foreground">共 {total} 位成员 · {showFullMembers ? `已加载 ${items.length} 位` : `仅展示 ${items.length} 位${active ? "成员预览" : "历史成员预览"}`}</p>
        {onManage && !accessChanged ? <Button type="button" variant="ghost" className="min-h-11 text-xs text-primary" onClick={onManage}>管理成员</Button> : canRead ? <Button type="button" variant="ghost" className="min-h-11 text-xs" disabled={members.isFetching || rechecking} onClick={() => void retryMembers()}>刷新成员</Button> : null}
      </div>
      {!canRead ? <p className="rounded-xl bg-secondary/50 px-3 py-2 text-xs leading-6 text-muted-foreground">{active ? "加入圈子后可继续浏览完整成员列表。" : "圈子已关闭，仅保留有限的历史成员预览。"}</p> : null}
      {canRead && members.isPending && !accessChanged ? <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />正在加载成员…</p> : null}
      {accessChanged || (canRead && members.isError) ? <StreamError
        message={accessChanged ? "成员访问权限已变化，已切换为有限预览。" : !members.data ? "成员加载失败，请重试。" : members.isFetchNextPageError ? "后续成员加载失败，已加载成员仍保留。" : "成员刷新失败，已加载成员仍保留。"}
        pending={members.isFetching || rechecking}
        onRetry={() => void retryMembers()}
      /> : null}
      {items.length ? <ul className="divide-y divide-border/50 border-y border-border/50">
        {items.map(member => <li key={member.userId} className="flex min-h-[72px] items-center gap-3 py-3" data-testid="circle-member-item">
          <UserAvatarLink href={`/profile/${member.userId}`} name={member.nickname} initials={member.initials || member.nickname.slice(0, 2)} className="size-11 text-xs" />
          <span className="min-w-0 flex-1"><strong className="block truncate text-sm">{member.nickname}</strong><span className="mt-0.5 block text-xs text-muted-foreground">加入于 {new Date(member.joinedAt).toLocaleDateString("zh-CN")}</span></span>
          <span className="shrink-0 text-xs font-semibold text-muted-foreground">{member.role === "owner" ? "圈主" : member.role === "admin" ? "管理员" : "成员"}</span>
        </li>)}
      </ul> : (showFullMembers ? members.data && !members.isError : true) ? <p className="py-10 text-center text-sm text-muted-foreground">{showFullMembers ? "当前没有可展示的成员。" : "当前没有可展示的成员预览。"}</p> : null}
      {showFullMembers && members.hasNextPage && !members.isFetchNextPageError ? <Button type="button" variant="outline" className="min-h-11" disabled={members.isFetching} onClick={() => void members.fetchNextPage()}>{members.isFetchingNextPage ? "正在加载…" : "加载更多成员"}</Button> : null}
      {showFullMembers && members.data && items.length > 0 && !members.hasNextPage ? <p className="py-3 text-center text-xs text-muted-foreground">已展示全部可见成员</p> : null}
    </section>
  );
}
