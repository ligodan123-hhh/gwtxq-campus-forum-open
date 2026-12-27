"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { invalidateCommunityContentQueries } from "@/hooks/community/query-invalidation";
import { appBootstrapQueryKey } from "@/lib/app-bootstrap-query";
import type { CommunityRepository } from "@/lib/community/repository";
import { subscribeCommunitySync } from "@/lib/community/sync-events";
import type { FeedLayout } from "@/components/feed-card";

const BackendContext = createContext(false);
const AppBootstrapContext = createContext(true);
const CommunityContext = createContext<CommunityRepository | null>(null);
const CommunityPreferencesContext = createContext<{
  layout: FeedLayout;
  setLayout: (layout: FeedLayout) => void;
} | null>(null);

export function useCommunityQueryClient() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 30 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
          mutations: { retry: 0 },
        },
      }),
  );

  useEffect(
    () =>
      subscribeCommunitySync((event) => {
        if (event.type === "content.changed") {
          void invalidateCommunityContentQueries(queryClient);
          return;
        }
        if (event.type === "unread.changed") {
          void queryClient.invalidateQueries({ queryKey: ["unread-summary"] });
          void queryClient.invalidateQueries({ queryKey: ["notifications"] });
          void queryClient.invalidateQueries({ queryKey: ["conversations"] });
          return;
        }
        if (event.type === "reports.changed") {
          void queryClient.invalidateQueries({ queryKey: ["me", "reports"] });
          void queryClient.invalidateQueries({ queryKey: ["admin", "reports"] });
          return;
        }
        void queryClient.invalidateQueries({ queryKey: ["me", "preferences"] });
        void queryClient.invalidateQueries({ queryKey: appBootstrapQueryKey });
      }),
    [queryClient],
  );

  return queryClient;
}

export function CommunityProviderFrame({
  children,
  enabled,
  bootstrapEnabled,
  repository,
  layout,
  setLayout,
  queryClient,
}: {
  children: ReactNode;
  enabled: boolean;
  bootstrapEnabled: boolean;
  repository: CommunityRepository;
  layout: FeedLayout;
  setLayout: (layout: FeedLayout) => void;
  queryClient: QueryClient;
}) {
  const preferences = useMemo(
    () => ({ layout, setLayout }),
    [layout, setLayout],
  );

  return (
    <BackendContext.Provider value={enabled}>
      <AppBootstrapContext.Provider value={bootstrapEnabled}>
        <CommunityContext.Provider value={repository}>
          <CommunityPreferencesContext.Provider value={preferences}>
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
          </CommunityPreferencesContext.Provider>
        </CommunityContext.Provider>
      </AppBootstrapContext.Provider>
    </BackendContext.Provider>
  );
}

export function useDatabaseBackend() {
  return useContext(BackendContext);
}

export function useAppBootstrapEnabled() {
  return useContext(AppBootstrapContext);
}

export function useCommunityRepository() {
  const value = useContext(CommunityContext);
  if (!value) throw new Error("useCommunityRepository 必须在 CommunityProvider 内使用。");
  return value;
}

export function useCommunityPreferences() {
  const value = useContext(CommunityPreferencesContext);
  if (!value) throw new Error("useCommunityPreferences 必须在 CommunityProvider 内使用。");
  return value;
}
