"use client";

import { LoaderCircle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";

export function AdminListPagination({
  total,
  hasMore,
  isLoadingMore,
  isLoadMoreError,
  onLoadMore,
  onRetry,
}: {
  total: number;
  hasMore: boolean;
  isLoadingMore: boolean;
  isLoadMoreError: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
}) {
  if (total === 0) return null;

  return (
    <div
      className="flex min-h-14 items-center justify-center border-t border-border/60 px-4 py-3"
      data-testid="admin-list-pagination"
    >
      {isLoadMoreError ? (
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-destructive">
          <span>下一页加载失败</span>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw className="size-3.5" />
            重试
          </Button>
        </div>
      ) : hasMore ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={isLoadingMore}
          aria-busy={isLoadingMore}
          onClick={onLoadMore}
        >
          {isLoadingMore ? (
            <>
              <LoaderCircle className="size-4 animate-spin" />
              正在加载
            </>
          ) : (
            "加载更多"
          )}
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">
          已显示全部 {total} 条
        </p>
      )}
    </div>
  );
}
