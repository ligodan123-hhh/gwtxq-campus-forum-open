"use client";

import { useQuery } from "@tanstack/react-query";

import {
  useAppBootstrapEnabled,
  useDatabaseBackend,
} from "@/components/server-state-provider";
import {
  appBootstrapQueryKey,
  fetchAppBootstrap,
} from "@/lib/app-bootstrap-query";

export { appBootstrapQueryKey, fetchAppBootstrap } from "@/lib/app-bootstrap-query";

export function useAppBootstrap() {
  const databaseBackend = useDatabaseBackend();
  const bootstrapEnabled = useAppBootstrapEnabled();

  return useQuery({
    queryKey: appBootstrapQueryKey,
    queryFn: fetchAppBootstrap,
    enabled: databaseBackend && bootstrapEnabled,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}
