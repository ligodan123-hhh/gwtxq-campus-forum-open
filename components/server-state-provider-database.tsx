"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  CommunityProviderFrame,
  useCommunityQueryClient,
} from "@/components/server-state-provider-core";
import type { FeedLayout } from "@/components/feed-card";
import { apiRequest } from "@/lib/api-client";
import type { AppBootstrapViewModel } from "@/lib/app-bootstrap";
import {
  appBootstrapQueryKey,
  fetchAppBootstrap,
} from "@/lib/app-bootstrap-query";
import { ApiCommunityRepository } from "@/lib/community/api-community-repository";

const LAYOUT_STORAGE_KEY = "gdufs-feed-layout";

function isFeedLayout(value: string | null): value is FeedLayout {
  return value === "comfortable" || value === "compact";
}

export function CommunityProvider({
  children,
  enabled,
  bootstrapEnabled = enabled,
}: {
  children: ReactNode;
  enabled: boolean;
  bootstrapEnabled?: boolean;
}) {
  const queryClient = useCommunityQueryClient();
  const [layout, setLayoutState] = useState<FeedLayout>("comfortable");
  const repository = useMemo(() => new ApiCommunityRepository(), []);

  useEffect(() => {
    try {
      const storedLayout = localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (isFeedLayout(storedLayout)) setLayoutState(storedLayout);
    } catch {
      // The server preference remains authoritative when storage is unavailable.
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (!enabled || !bootstrapEnabled) return () => {
      active = false;
    };

    void queryClient
      .fetchQuery({
        queryKey: appBootstrapQueryKey,
        queryFn: fetchAppBootstrap,
        staleTime: 60_000,
      })
      .then((bootstrap) => {
        if (!active || !bootstrap.authenticated) return;
        setLayoutState(bootstrap.preferences.feedLayout);
        try {
          localStorage.setItem(LAYOUT_STORAGE_KEY, bootstrap.preferences.feedLayout);
        } catch {
          // Browser storage is only a display preference cache.
        }
        queryClient.setQueryData(["unread-summary"], bootstrap.unread);
        queryClient.setQueryData(["announcements", "active"], bootstrap.announcements);
        queryClient.setQueryData(["policies", "current"], bootstrap.policies);
        queryClient.setQueryData(
          ["notifications", "important-presentation"],
          bootstrap.importantPresentation,
        );
        queryClient.setQueryData(["me", "preferences"], bootstrap.preferences);
        queryClient.setQueryData(["session"], {
          authenticated: true,
          user: bootstrap.viewer
            ? {
                id: bootstrap.viewer.id,
                email: bootstrap.viewer.email,
                handle: bootstrap.viewer.handle,
                emailVerified: bootstrap.viewer.emailVerified,
                campusEmailVerified: bootstrap.viewer.campusEmailVerified,
                campusAccessStatus: bootstrap.viewer.campusAccessStatus,
              }
            : undefined,
          capabilities: bootstrap.capabilities,
          profile: bootstrap.viewer
            ? {
                nickname: bootstrap.viewer.nickname,
                initials: bootstrap.viewer.initials,
                avatarMediaId: bootstrap.viewer.avatarMediaId,
              }
            : undefined,
        });
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [bootstrapEnabled, enabled, queryClient]);

  const setLayout = useCallback(
    (nextLayout: FeedLayout) => {
      setLayoutState(nextLayout);
      try {
        localStorage.setItem(LAYOUT_STORAGE_KEY, nextLayout);
      } catch {
        // The visual preference still applies when storage is unavailable.
      }
      if (!enabled) return;
      queryClient.setQueryData<AppBootstrapViewModel>(
        appBootstrapQueryKey,
        (current) =>
          current
            ? {
                ...current,
                preferences: { ...current.preferences, feedLayout: nextLayout },
              }
            : current,
      );
      queryClient.setQueryData<Record<string, unknown>>(
        ["me", "preferences"],
        (current) => ({ ...(current ?? {}), feedLayout: nextLayout }),
      );
      void apiRequest("/api/me/preferences", {
        method: "PATCH",
        body: JSON.stringify({ feedLayout: nextLayout }),
      }).catch(() => undefined);
    },
    [enabled, queryClient],
  );

  return (
    <CommunityProviderFrame
      enabled={enabled}
      bootstrapEnabled={bootstrapEnabled}
      repository={repository}
      layout={layout}
      setLayout={setLayout}
      queryClient={queryClient}
    >
      {children}
    </CommunityProviderFrame>
  );
}

/** Backwards-compatible alias while remaining server-only screens are migrated. */
export const ServerStateProvider = CommunityProvider;

export {
  useAppBootstrapEnabled,
  useCommunityPreferences,
  useCommunityRepository,
  useDatabaseBackend,
} from "@/components/server-state-provider-core";
