"use client";

import type { ReactNode } from "react";
import { MoreHorizontal, Pin, VolumeX } from "lucide-react";

import { UnreadBadge } from "@/components/unread-badge";
import { Button } from "@/components/ui/button";
import type { ConversationViewModel } from "@/lib/message-center";
import { cn } from "@/lib/utils";

type ConversationRowProps = {
  conversation: ConversationViewModel;
  avatar: ReactNode;
  identityMark?: ReactNode;
  badges?: ReactNode;
  divided?: boolean;
  onOpen: () => void;
  onMore?: () => void;
};

export function ConversationRow({
  conversation,
  avatar,
  identityMark,
  badges,
  divided,
  onOpen,
  onMore,
}: ConversationRowProps) {
  return (
    <article
      className={cn(
        "relative flex min-h-[72px] min-w-0 items-center gap-3 px-4 py-3 last:mb-0",
        divided && "border-t border-border/50",
      )}
    >
      <button
        type="button"
        aria-label={`打开会话：${conversation.title}`}
        className="absolute inset-0 z-10 transition-colors active:bg-secondary/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35"
        onClick={onOpen}
      />
      <div className="relative z-20 shrink-0">{avatar}</div>
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="truncate text-[16px] font-bold">{conversation.title}</h3>
          {identityMark}
          {conversation.secondaryTitle ? (
            <span className="max-w-[42%] truncate text-[11px] text-muted-foreground">
              {conversation.secondaryTitle}
            </span>
          ) : null}
          {conversation.pinned ? <Pin className="size-3.5 shrink-0 fill-muted-foreground/60 text-muted-foreground/60" aria-label="已置顶" /> : null}
          {conversation.muted ? <VolumeX className="size-3.5 shrink-0 text-muted-foreground" aria-label="免打扰" /> : null}
          <time className="num ml-auto shrink-0 text-[13px] text-muted-foreground">{conversation.latestAt}</time>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[14px] text-secondary-foreground">
            {conversation.latestMessage || conversation.secondaryTitle || "还没有消息"}
          </p>
          {badges ? <div className="flex shrink-0 items-center gap-1">{badges}</div> : null}
          <UnreadBadge count={conversation.unread} muted={conversation.muted} />
        </div>
      </div>
      {onMore ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`更多会话操作：${conversation.title}`}
          className="relative z-20 -mr-2 size-11 shrink-0 rounded-full text-muted-foreground"
          onClick={onMore}
        >
          <MoreHorizontal className="size-4.5" />
        </Button>
      ) : null}
    </article>
  );
}
