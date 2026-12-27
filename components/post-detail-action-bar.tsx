"use client";

import { Bookmark, Copy, Heart, MessageCircle, Share2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { PostInteractionState } from "@/lib/community/types";
import { WECHAT_COPY_FALLBACK_HINT, copyCurrentUrl, isWeChatBrowser } from "@/lib/wechat-client";
import { cn } from "@/lib/utils";

export function PostDetailFooter({ children }: { children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [placement, setPlacement] = useState<{ mobile: boolean; target: HTMLElement } | null>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    // Keep intercepted details inside their dialog for focus, stacking and
    // screen readers, while escaping the article's clipping/paint containment.
    const target = anchor.current?.closest<HTMLElement>("[data-post-overlay-shell]") ?? document.body;
    const update = () => setPlacement({ mobile: media.matches, target });
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const footer = (
    <div data-post-detail-footer className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background px-3 pb-[calc(env(safe-area-inset-bottom)+.5rem)] pt-2 shadow-[0_-8px_24px_rgba(23,32,29,.06)] sm:static sm:z-auto sm:mt-5 sm:rounded-[16px] sm:border sm:bg-card sm:p-2 sm:shadow-none">
      <div className="mx-auto w-full max-w-[720px]">{children}</div>
    </div>
  );
  return <><span ref={anchor} hidden />{placement ? placement.mobile ? createPortal(footer, placement.target) : footer : null}</>;
}

export function PostDetailActionBar({
  postId,
  interactions,
  error,
  disabledReason,
  commentDisabledReason,
  onLike,
  onSave,
  onComment,
  onShare,
}: {
  postId: string;
  interactions: PostInteractionState;
  error?: string;
  disabledReason?: string;
  commentDisabledReason?: string;
  onLike: () => void;
  onSave: () => void;
  onComment: () => void;
  onShare?: () => void;
}) {
  const actionClass = "tap-feedback inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[12px] px-2 text-sm font-semibold tabular-nums text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45 disabled:opacity-50";
  const [wechat, setWechat] = useState(false);
  const [shareNotice, setShareNotice] = useState("");
  useEffect(() => {
    setWechat(isWeChatBrowser());
  }, []);
  return (
    <>
      <div aria-label="帖子互动" className="flex items-center gap-1.5">
        <button
          type="button"
          data-detail-action="comment"
          aria-label={commentDisabledReason ?? "评论区入口"}
          disabled={Boolean(commentDisabledReason)}
          title={commentDisabledReason}
          className={cn(actionClass, "min-w-0 flex-1 justify-start bg-secondary/55 px-3 text-left font-medium")}
          onClick={onComment}
        >
          <MessageCircle className="size-4 shrink-0" />
          <span className="truncate">{commentDisabledReason ? "暂不可评论" : "写评论"}</span>
          <span className="ml-auto text-xs tabular-nums">{interactions.commentCount}</span>
        </button>
        <button
          type="button"
          data-detail-action="like"
          data-feed-action="like"
          data-post-id={postId}
          aria-label={interactions.liked ? "取消点赞" : "点赞"}
          aria-pressed={interactions.liked}
          disabled={Boolean(disabledReason)}
          title={disabledReason}
          className={cn(actionClass, interactions.liked && "bg-kapok/10 text-kapok")}
          onClick={onLike}
        >
          <Heart className={cn("size-5", interactions.liked && "fill-current")} />
          <span>{interactions.likeCount}</span>
        </button>
        <button
          type="button"
          data-detail-action="save"
          data-feed-action="save"
          data-post-id={postId}
          aria-label={interactions.saved ? "取消收藏" : "加入收藏"}
          aria-pressed={interactions.saved}
          disabled={Boolean(disabledReason)}
          title={disabledReason}
          className={cn(actionClass, interactions.saved && "bg-primary/10 text-primary")}
          onClick={onSave}
        >
          <Bookmark className={cn("size-5", interactions.saved && "fill-current")} />
          <span>{interactions.saveCount}</span>
        </button>
        {onShare ? (
          <button
            type="button"
            data-detail-action="share"
            aria-label={wechat ? "复制链接" : "分享到聊天"}
            className={cn(actionClass, "text-primary")}
            onClick={() => {
              if (!wechat) {
                onShare();
                return;
              }
              void copyCurrentUrl().then((ok) => setShareNotice(ok ? "链接已复制。" : WECHAT_COPY_FALLBACK_HINT));
            }}
          >
            {wechat ? <Copy className="size-5" /> : <Share2 className="size-5" />}
          </button>
        ) : null}
      </div>
      {shareNotice ? <p role="status" className="mt-1 text-xs text-muted-foreground">{shareNotice}</p> : null}
      {disabledReason || commentDisabledReason ? <p role="status" className="mt-1 text-xs text-muted-foreground">{disabledReason || commentDisabledReason}</p> : null}
      {error ? <p role="alert" className="mt-1 text-xs text-destructive">{error}</p> : null}
    </>
  );
}
