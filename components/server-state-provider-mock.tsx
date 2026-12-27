"use client";

import { useCallback, useMemo, type ReactNode } from "react";

import {
  CommunityProviderFrame,
  useCommunityQueryClient,
} from "@/components/server-state-provider-core";
import { useMockStore } from "@/hooks/use-mock-store";
import { ApiCommunityRepository } from "@/lib/community/api-community-repository";
import { MockCommunityRepository } from "@/lib/community/mock-community-repository";
import type { CommunityRepository } from "@/lib/community/repository";
import type { FeedLayout } from "@/components/feed-card";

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
  const store = useMockStore();
  const setLayout = useCallback(
    (layout: FeedLayout) => store.setLayoutPreference(layout),
    [store.setLayoutPreference],
  );
  const repository = useMemo<CommunityRepository>(() => {
    if (enabled) return new ApiCommunityRepository();
    return new MockCommunityRepository({
      state: store.state,
      toggleLikePost: store.toggleLikePost,
      toggleSavePost: store.toggleSavePost,
      toggleFollow: store.toggleFollow,
      blockUser: store.blockUser,
      muteFeedSource: store.muteFeedSource,
      muteContentType: store.muteContentType,
      unmuteContentType: store.unmuteContentType,
      addReportRecord: store.addReportRecord,
      deletePost: store.deletePost,
    });
  }, [enabled, store]);
  const layout = store.state.layout === "compact" ? "compact" : "comfortable";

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
