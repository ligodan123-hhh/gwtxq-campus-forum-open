"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { PageSkeleton } from "@/components/page-skeleton";
import { RemoteAvatar } from "@/components/remote-avatar";
import { RemoteMediaGallery } from "@/components/remote-media-gallery";
import { pendingDetailPreviewKey } from "@/lib/community/detail-preview";
import type { ContentViewModel } from "@/lib/community/types";

export default function Loading() {
  const queryClient = useQueryClient();
  const preview = queryClient.getQueryData<ContentViewModel>(pendingDetailPreviewKey);

  useEffect(() => () => {
    queryClient.removeQueries({ queryKey: pendingDetailPreviewKey, exact: true });
  }, [queryClient]);

  if (!preview) return <PageSkeleton variant="detail" label="内容详情正在加载" />;

  return (
    <div role="status" aria-live="polite" aria-busy="true" className="detail-preview-enter -mx-4 -mt-2 sm:-mx-5">
      <span className="sr-only">内容详情正在加载</span>
      <div className="flex h-[52px] items-center border-b border-border/45 px-4 text-sm font-medium sm:px-5">内容详情</div>
      <article className="px-4 py-4 sm:px-5">
        <div className="flex items-center gap-3">
          <RemoteAvatar
            url={preview.author.avatarUrl}
            initials={preview.author.initials}
            name={preview.author.name}
            className="size-12"
          />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{preview.author.name}</p>
            <p className="mt-1 text-xs text-muted-foreground">{preview.meta}</p>
          </div>
        </div>
        {preview.hasExplicitTitle ? <h1 className="mt-5 text-[22px] font-bold leading-8">{preview.title}</h1> : null}
        <p className="mt-3 whitespace-pre-wrap text-[15px] leading-7 text-foreground/85">{preview.summary}</p>
        {preview.media.remote.length ? (
          <div className="mt-4">
            <RemoteMediaGallery media={preview.media.remote} displayVariant="feed" priority />
          </div>
        ) : null}
        <div className="mt-4 grid grid-cols-4 border-y border-border/45 py-3" aria-hidden="true">
          {[preview.interactions.likeCount, preview.interactions.commentCount, preview.interactions.saveCount, 0].map((count, index) => (
            <span key={index} className="text-center text-xs text-muted-foreground">{count}</span>
          ))}
        </div>
      </article>
    </div>
  );
}
