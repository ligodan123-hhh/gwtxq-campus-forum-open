"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";

import {
  useCommunityPreferences,
  useCommunityRepository,
} from "@/components/server-state-provider";
import {
  applyCommunityContentPatch,
  cancelCommunityContentQueries,
  invalidateCommunityContentQueries,
  restoreCommunityContentSnapshots,
} from "@/hooks/community/query-invalidation";
import { broadcastCommunitySync } from "@/lib/community/sync-events";
import type {
  CommunityCommandResult,
  ContentReportInput,
  ContentFeedPage,
  ContentViewModel,
  FeedQuery,
} from "@/lib/community/types";
import { useMeaningfulUi } from "@/hooks/use-meaningful-ui";
import { isPendingFeedReturn } from "@/lib/post-routes";

export function useCommunityFeed(
  queryInput: FeedQuery,
  initialPage?: ContentFeedPage,
) {
  const repository = useCommunityRepository();
  const preferences = useCommunityPreferences();
  const queryClient = useQueryClient();
  const [errorMessage, setErrorMessage] = useState("");
  const [returningFromDetail] = useState(() => isPendingFeedReturn());
  const [pendingHeadPage, setPendingHeadPage] =
    useState<ContentFeedPage | null>(null);
  const desiredInteractionsRef = useRef(new Map<string, boolean>());
  const interactionVersionsRef = useRef(new Map<string, number>());
  const queryKey = useMemo(
    () => ["community-feed", queryInput.mode, queryInput.filter] as const,
    [queryInput.filter, queryInput.mode],
  );
  const remoteQuery = useInfiniteQuery({
    queryKey,
    enabled: repository.mode === "api",
    queryFn: ({ pageParam }) => repository.fetchFeedPage(queryInput, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialData:
      repository.mode === "api" && initialPage
        ? { pages: [initialPage], pageParams: [null] }
        : undefined,
    initialDataUpdatedAt: initialPage ? Date.now() : undefined,
    staleTime: returningFromDetail ? 120_000 : initialPage ? 30_000 : 0,
    refetchOnMount: returningFromDetail ? false : undefined,
    refetchOnWindowFocus: returningFromDetail ? false : undefined,
  });
  const interaction = useMutation({
    scope: { id: "community-feed-interactions" },
    mutationFn: ({ contentId, action, active }: {
      contentId: string;
      action: "like" | "save";
      active: boolean;
      version: number;
    }) => repository.toggleInteraction(contentId, action, active),
    onMutate: async ({ contentId, action, active }) => {
      setErrorMessage("");
      if (repository.mode !== "api") return undefined;
      await cancelCommunityContentQueries(queryClient);
      const current = queryClient.getQueriesData<InfiniteData<ContentFeedPage>>({
        queryKey: ["community-feed"],
      }).flatMap(([, value]) => value?.pages.flatMap((page) => page.items) ?? [])
        .find((item) => item.contentId === contentId);
      if (!current) return { snapshots: [] };
      const snapshots = applyCommunityContentPatch(queryClient, {
        contentId,
        ...(action === "like"
          ? {
              liked: active,
              likeCount: Math.max(
                0,
                current.interactions.likeCount
                  + (active === current.interactions.liked ? 0 : active ? 1 : -1),
              ),
            }
          : {
              saved: active,
              saveCount: Math.max(
                0,
                current.interactions.saveCount
                  + (active === current.interactions.saved ? 0 : active ? 1 : -1),
              ),
            }),
      });
      return { snapshots };
    },
    onSuccess: (result, variables, context) => {
      const key = `${variables.contentId}:${variables.action}`;
      const latest = interactionVersionsRef.current.get(key) === variables.version;
      if (!result.ok) {
        if (latest) {
          restoreCommunityContentSnapshots(queryClient, context?.snapshots ?? []);
          setErrorMessage(result.error);
        }
        return;
      }
      if (repository.mode === "api" && latest) {
        applyCommunityContentPatch(queryClient, result.data);
        broadcastCommunitySync({
          type: "content.changed",
          contentId: variables.contentId,
        });
      }
    },
    onError: (error, variables, context) => {
      const key = `${variables.contentId}:${variables.action}`;
      if (interactionVersionsRef.current.get(key) !== variables.version) return;
      restoreCommunityContentSnapshots(
        queryClient,
        context?.snapshots ?? [],
      );
      setErrorMessage(error instanceof Error ? error.message : "互动失败，请稍后重试。");
    },
    onSettled: (_result, _error, variables) => {
      const key = `${variables.contentId}:${variables.action}`;
      if (interactionVersionsRef.current.get(key) === variables.version)
        desiredInteractionsRef.current.delete(key);
    },
  });

  const mockItems = repository.getFeedSnapshot(queryInput);
  const remotePages = remoteQuery.data?.pages;
  const items = repository.mode === "mock"
    ? mockItems ?? []
    : remotePages?.flatMap((page) => page.items) ?? [];
  const sessionId = remotePages?.find((page) => page.sessionId)?.sessionId ?? null;
  const loading = repository.mode === "api" && remoteQuery.isLoading;
  useMeaningfulUi(!loading, "/");

  useEffect(() => {
    if (
      repository.mode !== "api" ||
      !returningFromDetail ||
      !initialPage ||
      !remotePages?.[0]
    ) {
      return;
    }
    const incoming = initialPage.items.map((item) => item.contentId).join("|");
    const current = remotePages[0].items.map((item) => item.contentId).join("|");
    setPendingHeadPage(incoming && incoming !== current ? initialPage : null);
  }, [initialPage, remotePages, repository.mode, returningFromDetail]);

  function showPendingHeadPage() {
    if (!pendingHeadPage) return;
    queryClient.setQueryData<InfiniteData<ContentFeedPage>>(queryKey, {
      pages: [pendingHeadPage],
      pageParams: [null],
    });
    setPendingHeadPage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function run<T>(
    command: () => Promise<CommunityCommandResult<T>>,
  ): Promise<CommunityCommandResult<T>> {
    const result = await command();
    if (!result.ok) setErrorMessage(result.error);
    if (repository.mode === "api" && result.ok) {
      void invalidateCommunityContentQueries(queryClient);
    }
    return result;
  }

  return {
    items,
    sessionId,
    layout: preferences.layout,
    setLayout: preferences.setLayout,
    loading,
    error: errorMessage || (remoteQuery.isError ? "暂时无法读取内容，请稍后重试。" : ""),
    hasNextPage: Boolean(remoteQuery.hasNextPage),
    loadingMore: remoteQuery.isFetchingNextPage,
    loadMore: () => remoteQuery.fetchNextPage(),
    retry: () => remoteQuery.refetch(),
    hasNewItems: Boolean(pendingHeadPage),
    showNewItems: showPendingHeadPage,
    toggleInteraction: (contentId: string, action: "like" | "save") => {
      const key = `${contentId}:${action}`;
      const current = items.find((item) => item.contentId === contentId);
      const active = desiredInteractionsRef.current.get(key)
        ?? (action === "like"
          ? current?.interactions.liked
          : current?.interactions.saved)
        ?? false;
      const nextActive = !active;
      const version = (interactionVersionsRef.current.get(key) ?? 0) + 1;
      desiredInteractionsRef.current.set(key, nextActive);
      interactionVersionsRef.current.set(key, version);
      interaction.mutate({ contentId, action, active: nextActive, version });
    },
    followUser: (userId: string) => run(() => repository.followUser(userId)),
    blockUser: (userId: string) => run(() => repository.blockUser(userId)),
    hideContent: (contentId: string) => run(() => repository.hideContent(contentId, sessionId)),
    undoHideContent: (contentId: string) => run(() => repository.undoHideContent(contentId)),
    reduceSimilar: (content: ContentViewModel) => run(() => repository.reduceSimilar(content)),
    undoReduceSimilar: (content: ContentViewModel) => run(() => repository.undoReduceSimilar(content)),
    muteSource: (content: ContentViewModel) => run(() => repository.muteSource(content)),
    reportContent: (content: ContentViewModel, input: ContentReportInput) =>
      run(() => repository.reportContent(content, input)),
    deleteContent: (contentId: string) => run(() => repository.deleteContent(contentId)),
    recordOpen: (contentId: string) => repository.recordOpen(contentId, sessionId),
  };
}
