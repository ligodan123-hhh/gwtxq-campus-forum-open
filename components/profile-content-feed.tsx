"use client";

import { CommunityContentCard } from "@/components/community-content-card";
import type { FeedLayout } from "@/components/feed-card";
import { usePost } from "@/hooks/community/use-post";
import type { ContentViewModel } from "@/lib/community/types";

function ProfileContentItem({
  content,
  layout,
  onMore,
}: {
  content: ContentViewModel;
  layout: FeedLayout;
  onMore?: (content: ContentViewModel) => void;
}) {
  const post = usePost({
    contentId: content.contentId,
    remote: content.interactions,
  });

  return (
    <CommunityContentCard
      content={{ ...content, interactions: post.interactions }}
      layout={layout}
      onLike={post.toggleLike}
      onSave={post.toggleSave}
      onMore={onMore ? () => onMore(content) : undefined}
      contextLabel={onMore ? "我的发布" : undefined}
    />
  );
}

export function ProfileContentFeed({
  items,
  layout = "comfortable",
  onMore,
}: {
  items: ContentViewModel[];
  layout?: FeedLayout;
  onMore?: (content: ContentViewModel) => void;
}) {
  if (layout === "compact") {
    return (
      <div className="columns-2 gap-2.5" data-testid="profile-content-feed">
        {items.map((content) => (
          <div key={content.contentId} className="mb-3 break-inside-avoid">
            <ProfileContentItem content={content} layout="compact" onMore={onMore} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-3.5" data-testid="profile-content-feed">
      {items.map((content) => (
        <ProfileContentItem key={content.contentId} content={content} layout="comfortable" onMore={onMore} />
      ))}
    </div>
  );
}
