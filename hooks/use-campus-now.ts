"use client";

import { useQuery } from "@tanstack/react-query";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { useMockCampusNow } from "@/hooks/mock-bridge";
import { apiRequest } from "@/lib/api-client";
import type { CampusNowItem } from "@/lib/campus-now";

export function useCampusNow(initialItems?: CampusNowItem[]) {
  const databaseMode = useDatabaseBackend();
  const mockItems = useMockCampusNow();
  const query = useQuery({
    queryKey: ["campus-now"],
    queryFn: () => apiRequest<{ items: CampusNowItem[] }>("/api/campus-now"),
    enabled: databaseMode,
    initialData:
      databaseMode && initialItems ? { items: initialItems } : undefined,
    initialDataUpdatedAt: initialItems ? Date.now() : undefined,
    staleTime: initialItems ? 60_000 : 20_000,
  });
  return {
    items: databaseMode ? query.data?.items ?? [] : mockItems ?? [],
    loading: databaseMode && query.isLoading,
    error: databaseMode && query.isError,
    retry: () => query.refetch(),
  };
}
