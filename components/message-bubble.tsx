"use client";

import type { ReactNode } from "react";

import type { DeliveryStatus } from "@/lib/message-center";
import { cn } from "@/lib/utils";

type MessageBubbleProps = {
  messageId: string;
  mine: boolean;
  group: boolean;
  senderName: string;
  avatar: ReactNode;
  identityMark?: ReactNode;
  roleLabel?: string;
  body?: string;
  quote?: ReactNode;
  task?: ReactNode;
  media?: ReactNode;
  reactions?: ReactNode;
  recalled?: boolean;
  /** 收藏表情（图片消息 body=[表情]）：无气泡裸图 */
  sticker?: boolean;
  /** 1–3 个纯表情：抖音式大表情，无气泡 */
  bigEmoji?: boolean;
  /** 单聊里自己最后一条消息的对方阅读状态 */
  readReceipt?: "read" | "unread" | null;
  timeLabel: string;
  deliveryStatus?: DeliveryStatus;
  onOpenActions?: () => void;
  /** 连续消息只在最后一条下显示时间；发送中/失败始终显示 */
  showMeta?: boolean;
  /** 连续消息只在最后一条旁显示对方头像，其余位置留白对齐 */
  showAvatar?: boolean;
  /** 自己的消息是否显示头像（v2 聊天里不显示） */
  ownAvatar?: boolean;
};

function deliveryLabel(status: DeliveryStatus) {
  if (status === "sending") return "发送中";
  if (status === "failed") return "发送失败";
  return "";
}

export function MessageBubble({
  messageId,
  mine,
  group,
  senderName,
  avatar,
  identityMark,
  roleLabel,
  body,
  quote,
  task,
  media,
  reactions,
  recalled = false,
  sticker = false,
  bigEmoji = false,
  readReceipt = null,
  timeLabel,
  deliveryStatus = "sent",
  onOpenActions,
  showMeta = true,
  showAvatar = true,
  ownAvatar = true,
}: MessageBubbleProps) {
  const statusLabel = deliveryLabel(deliveryStatus);
  const metaVisible = showMeta || deliveryStatus !== "sent";
  const bare = sticker || bigEmoji;

  return (
    <article
      data-message-bubble="true"
      data-message-id={messageId}
      data-message-owner={mine ? "me" : "peer"}
      data-delivery-status={deliveryStatus}
      className={cn(
        "group/message msg-in flex items-end gap-2",
        mine ? "justify-end" : "justify-start",
      )}
    >
      {!mine ? (
        <div className={cn("mb-1 shrink-0", !showAvatar && "invisible")} aria-hidden={!showAvatar || undefined}>
          {avatar}
        </div>
      ) : null}

      <div className={cn("flex min-w-0 max-w-[78%] flex-col", mine ? "items-end" : "items-start")}>
        {group && !mine ? (
          <div
            data-message-sender="true"
            className="mb-1 flex min-w-0 items-center gap-1.5 px-1 text-[11px] font-medium leading-4 text-foreground/60"
          >
            <span className="truncate">{senderName}</span>
            {identityMark}
            {roleLabel ? <span className="truncate text-muted-foreground/80">{roleLabel}</span> : null}
          </div>
        ) : null}

        <div
          role={onOpenActions ? "button" : undefined}
          tabIndex={onOpenActions ? 0 : undefined}
          aria-label={onOpenActions ? "打开消息操作" : undefined}
          className={cn(
            "break-words transition-opacity duration-200",
            !bare && "rounded-[18px] px-3.5 py-2",
            onOpenActions && "tap-feedback cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/30",
            !bare &&
              (mine
                ? "rounded-br-[6px] bg-primary text-primary-foreground"
                : "rounded-bl-[6px] border border-border/70 bg-card text-foreground"),
            // 发送中半透明，确认后变实色；失败加木棉色描边，点开可重发
            deliveryStatus === "sending" && "opacity-70",
            deliveryStatus === "failed" && "ring-2 ring-kapok ring-offset-1 ring-offset-background",
          )}
          onClick={(event) => {
            if (!onOpenActions || (event.target as HTMLElement).closest("a,button")) return;
            onOpenActions();
          }}
          onKeyDown={(event) => {
            if (!onOpenActions || (event.key !== "Enter" && event.key !== " ")) return;
            event.preventDefault();
            onOpenActions();
          }}
        >
          {quote}
          {task}
          {body ? (
            <p
              data-message-content="true"
              className={cn(
                "whitespace-pre-wrap text-[15px] font-normal leading-6",
                bigEmoji && "text-[40px] leading-[48px]",
                recalled && "text-[13px] italic opacity-65",
              )}
            >
              {body}
            </p>
          ) : null}
          {media}
        </div>
        {metaVisible ? (
          <div
            data-message-meta="true"
            className={cn(
              "mt-1 flex min-h-4 items-center gap-1.5 px-1 text-[11px] font-normal leading-4 tabular-nums text-muted-foreground",
              deliveryStatus === "failed" && "text-kapok",
            )}
          >
            {statusLabel ? (
              <span className={cn(deliveryStatus === "failed" && "font-semibold")}>{statusLabel}</span>
            ) : null}
            {deliveryStatus === "failed" && onOpenActions ? <span>· 点按重发</span> : null}
            {readReceipt ? (
              <span className={cn(readReceipt === "read" && "text-primary")}>
                {readReceipt === "read" ? "已读" : "未读"}
              </span>
            ) : null}
            <time>{timeLabel}</time>
          </div>
        ) : null}
        {reactions ? <div className="mt-1 flex flex-wrap gap-1 px-1">{reactions}</div> : null}
      </div>

      {mine && ownAvatar ? <div className="mb-1 shrink-0">{avatar}</div> : null}
    </article>
  );
}
