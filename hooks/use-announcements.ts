"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { useAppBootstrap, appBootstrapQueryKey } from "@/hooks/use-app-bootstrap";
import type { AppBootstrapViewModel } from "@/lib/app-bootstrap";
import type { AnnouncementViewModel } from "@/lib/announcements";
import { apiRequest } from "@/lib/api-client";

export const activeAnnouncementsQueryKey = ["announcements", "active"] as const;

export function useActiveAnnouncements() {
  const databaseBackend = useDatabaseBackend();
  const queryClient = useQueryClient();
  const bootstrap = useAppBootstrap();
  const query = useQuery({
    queryKey: activeAnnouncementsQueryKey,
    queryFn: () =>
      apiRequest<{ items: AnnouncementViewModel[] }>("/api/announcements"),
    enabled: databaseBackend && bootstrap.isSuccess,
    initialData: () =>
      bootstrap.data?.announcements ??
      queryClient.getQueryData<AppBootstrapViewModel>(appBootstrapQueryKey)
        ?.announcements,
    initialDataUpdatedAt: () =>
      queryClient.getQueryState(appBootstrapQueryKey)?.dataUpdatedAt,
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const receipt = useMutation({
    mutationFn: (input: {
      id: string;
      action: "read" | "dismiss" | "confirm";
    }) =>
      apiRequest("/api/announcements", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: activeAnnouncementsQueryKey }),
  });
  return {
    enabled: databaseBackend,
    items: query.data?.items ?? [],
    loading: query.isLoading,
    error: query.error,
    receipt,
  };
}
