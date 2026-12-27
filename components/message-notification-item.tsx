"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type MessageNotificationItemProps = {
  notificationId: string;
  read: boolean;
  divided?: boolean;
  avatar: ReactNode;
  actorLabel: string;
  actorHref?: string;
  identityMark?: ReactNode;
  categoryLabel?: string;
  title?: string;
  actionLabel?: string;
  content?: string | null;
  replyText?: string;
  timeLabel: string;
  targetLabel?: string;
  onOpen?: () => void;
  actions?: ReactNode;
};

export function MessageNotificationItem({
  notificationId,
  read,
  divided,
  avatar,
  actorLabel,
  actorHref,
  identityMark,
  categoryLabel,
  title,
  actionLabel,
  content,
  replyText,
  timeLabel,
  targetLabel,
  onOpen,
  actions,
}: MessageNotificationItemProps) {
  return (
    <article
      data-notification-item="true"
      data-notification-id={notificationId}
      className={cn(
        "relative flex min-w-0 items-start gap-3 px-3.5 py-3.5",
        divided && "border-t border-border/60",
        !read && "bg-primary/[0.035]",
      )}
    >
      {onOpen ? (
        <button
          type="button"
          aria-label={`查看通知：${actorLabel}`}
          className="tap-feedback absolute inset-0 z-10 rounded-[20px] focus:outline-none focus:ring-2 focus:ring-primary/30"
          onClick={onOpen}
        />
      ) : null}
      <div className="relative z-20 shrink-0">
        {actorHref ? (
          <Link
            href={actorHref}
            aria-label={`查看主页：${actorLabel}`}
            className="tap-feedback flex min-h-11 min-w-11 items-center justify-center rounded-full"
          >
            {avatar}
          </Link>
        ) : avatar}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          {actorHref ? (
            <Link
              href={actorHref}
              data-notification-actor="true"
              className="relative z-20 -my-3 inline-flex min-h-11 items-center truncate text-[13px] font-semibold text-foreground hover:underline"
            >
              {actorLabel}
            </Link>
          ) : (
            <span data-notification-actor="true" className="truncate text-[13px] font-semibold text-foreground/75">
              {actorLabel}
            </span>
          )}
          {identityMark}
          {!read ? <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="未读通知" /> : null}
          {categoryLabel ? (
            <span className="shrink-0 rounded-full bg-secondary/70 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
              {categoryLabel}
            </span>
          ) : null}
          <time className="ml-auto shrink-0 text-[10px] text-muted-foreground/70 tabular-nums">{timeLabel}</time>
        </div>
        {title ? <h3 className="mt-1 text-[14px] font-bold leading-5 text-foreground">{title}</h3> : null}
        {actionLabel ? (
          <p data-notification-action="true" className="mt-1 text-[14px] leading-5 text-foreground/90">
            {actionLabel}
          </p>
        ) : null}
        {content ? (
          <p
            data-notification-content="true"
            className={cn(
              "mt-1 line-clamp-2 text-[15px] leading-6",
              actionLabel ? "text-muted-foreground" : "text-foreground/85",
            )}
          >
            {actionLabel ? `「${content}」` : content}
          </p>
        ) : null}
        {replyText ? (
          <p className="mt-2 rounded-[14px] bg-primary/10 p-3 text-sm leading-6 text-primary">
            已回复：{replyText}
          </p>
        ) : null}
        {targetLabel ? <span className="mt-1 block text-xs font-medium text-primary">{targetLabel} →</span> : null}
        {actions ? <div className="relative z-20 mt-2 flex min-w-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </article>
  );
}
