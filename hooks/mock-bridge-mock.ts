"use client";

/** 仅本地模拟模式：由 next.config.mjs 别名替换 `@/hooks/mock-bridge`。 */
import { useMemo } from "react";

import type {
  MockCampusNowBridge,
  MockInteractionSource,
  MockPostInteractions,
  MockShareBridge,
  MockUnreadBridge,
} from "@/hooks/mock-bridge-types";
import { useMockStore } from "@/hooks/use-mock-store";
import { projectMockCampusNow } from "@/lib/campus-now";
import {
  getAllFeedItems,
  getPostInteractions,
  getUnreadSummary,
} from "@/lib/mock-store";

export function useMockUnreadSummary(): MockUnreadBridge | null {
  const { state } = useMockStore();
  return useMemo(() => {
    const local = getUnreadSummary(state);
    return {
      total: local.totalUnread,
      chat: local.chatUnread,
      notifications: local.notificationUnread,
      dm: local.dmUnread,
      group: local.groupUnread,
      notificationByCategory: {
        interactions:
          local.notificationByCategory.likes +
          local.notificationByCategory.comments +
          local.notificationByCategory.follows,
        announcements: local.notificationByCategory.announcements,
        system: local.notificationByCategory.system,
      },
    };
  }, [state]);
}

export function useMockCampusNow(): MockCampusNowBridge | null {
  const { state } = useMockStore();
  return useMemo(() => {
    const dynamicIds = new Set(state.functionPosts.map((item) => item.detailId));
    return projectMockCampusNow(
      getAllFeedItems(state, state.profile.id).filter((item) =>
        dynamicIds.has(item.detailId),
      ),
    ).slice(0, 8);
  }, [state]);
}

export function useMockShareBridge(): MockShareBridge | null {
  const store = useMockStore();
  const conversations = store.state.conversations;
  return useMemo(
    () => ({
      conversations: (conversations ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        initials: c.initials,
        tab: c.tab,
        lastMessage: c.lastMessage,
      })),
      share: (conversationId, card) =>
        store.shareContentToConversation?.(conversationId, card),
    }),
    [conversations, store],
  );
}

export function useMockPostInteractions(
  source: MockInteractionSource | undefined,
): MockPostInteractions | null {
  const { state } = useMockStore();
  return source ? getPostInteractions(state, source) : null;
}
