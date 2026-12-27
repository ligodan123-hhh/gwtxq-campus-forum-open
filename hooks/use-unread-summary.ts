"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { useMockUnreadSummary } from "@/hooks/mock-bridge";
import { apiRequest } from "@/lib/api-client";
import type { UnreadSummary } from "@/lib/message-center";
import {
  emptyUnreadSummary,
  type AppBootstrapViewModel,
} from "@/lib/app-bootstrap";
import {
  appBootstrapQueryKey,
  useAppBootstrap,
} from "@/hooks/use-app-bootstrap";

export function useUnreadSummary() {
  const databaseBackend = useDatabaseBackend();
  const queryClient = useQueryClient();
  const bootstrap = useAppBootstrap();
  const localSummary = useMockUnreadSummary();
  const remote = useQuery({
    queryKey: ["unread-summary"],
    queryFn: () => apiRequest<UnreadSummary>("/api/me/unread"),
    enabled: databaseBackend && bootstrap.isSuccess,
    initialData: () =>
      bootstrap.data?.unread ??
      queryClient.getQueryData<AppBootstrapViewModel>(appBootstrapQueryKey)
        ?.unread,
    initialDataUpdatedAt: () =>
      queryClient.getQueryState(appBootstrapQueryKey)?.dataUpdatedAt,
    staleTime: 30_000,
    refetchInterval: () =>
      databaseBackend &&
      globalThis.document?.visibilityState === "visible"
        ? 30_000
        : false,
    refetchOnWindowFocus: true,
  });

  return {
    summary: databaseBackend
      ? remote.data ?? emptyUnreadSummary
      : localSummary ?? emptyUnreadSummary,
    isLoading: databaseBackend && remote.isLoading,
    refetch: remote.refetch,
  };
}
