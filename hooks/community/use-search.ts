"use client";

import { useEffect } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";

import { useCommunityRepository } from "@/components/server-state-provider";
import type { SearchQuery } from "@/lib/community/types";

export function useCommunitySearch(input: Omit<SearchQuery, "cursor">) {
  const repository = useCommunityRepository();
  const queryClient = useQueryClient();
  const normalized = input.query.trim();
  const query = useInfiniteQuery({
    queryKey: ["search", repository.mode, normalized, input.type ?? "all"],
    queryFn: ({ pageParam }) =>
      repository.search({ ...input, query: normalized, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: Boolean(normalized),
    staleTime: 15_000,
  });

  useEffect(() => {
    if (repository.mode === "mock")
      void queryClient.invalidateQueries({ queryKey: ["search", "mock"] });
  }, [queryClient, repository]);

  return {
    ...query,
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
  };
}
