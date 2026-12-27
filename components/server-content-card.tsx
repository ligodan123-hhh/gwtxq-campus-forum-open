"use client";

import { CommunityContentCard } from "@/components/community-content-card";
import { fromServerFeedItem } from "@/lib/community/server-feed-normalizer";
import type { ServerFeedItem } from "@/lib/community/types";

export function ServerContentCard({
  item,
  onLike,
  onSave,
  onMore,
  onOpen,
}: {
  item: ServerFeedItem;
  onLike: () => void;
  onSave: () => void;
  onMore?: () => void;
  onOpen?: () => void;
}) {
  return (
    <CommunityContentCard
      content={fromServerFeedItem(item)}
      layout="comfortable"
      onLike={onLike}
      onSave={onSave}
      onMore={onMore}
      onOpen={onOpen}
    />
  );
}
