import type { InfiniteData } from "@tanstack/react-query";

/** 只依赖消息 id 的最小形状，便于单元测试 */
export type PolledMessagePage = {
  items: Array<{ id: string }>;
  olderCursor: string | null;
  peerReadMessageId?: string | null;
  peerTyping?: boolean;
};

/** 距离上次聊天活动越久，轮询越慢：1 分钟内 3 秒，3 分钟内 5 秒，之后 8 秒。 */
export function nextChatPollDelay(idleMs: number) {
  if (idleMs < 60_000) return 3_000;
  if (idleMs < 180_000) return 5_000;
  return 8_000;
}

/**
 * 把「最新一页」合并进已加载的无限列表首页（最新的一页）。
 * 返回 null 表示没有变化；返回 "gap" 表示两次轮询之间新消息超过一页，
 * 需要整体重拉；否则返回合并后的数据。
 */
export function mergeLatestMessagePage<P extends PolledMessagePage>(
  current: InfiniteData<P> | undefined,
  latest: P,
): InfiniteData<P> | null | "gap" {
  if (!current?.pages.length) return null;
  const [head, ...rest] = current.pages;
  if (!latest.items.length) return head.items.length ? "gap" : null;
  const oldestLatestId = latest.items[0].id;
  const overlapIndex = head.items.findIndex((item) => item.id === oldestLatestId);
  if (overlapIndex < 0 && head.items.length && latest.olderCursor) return "gap";
  const kept = overlapIndex < 0 ? [] : head.items.slice(0, overlapIndex);
  const nextItems = [...kept, ...latest.items] as P["items"];
  const presenceChanged =
    (latest.peerReadMessageId !== undefined &&
      latest.peerReadMessageId !== head.peerReadMessageId) ||
    (latest.peerTyping !== undefined && latest.peerTyping !== head.peerTyping);
  const unchanged =
    !presenceChanged &&
    nextItems.length === head.items.length &&
    JSON.stringify(nextItems) === JSON.stringify(head.items);
  if (unchanged) return null;
  const nextHead: P = { ...head, items: nextItems };
  if (latest.peerReadMessageId !== undefined)
    nextHead.peerReadMessageId = latest.peerReadMessageId;
  if (latest.peerTyping !== undefined) nextHead.peerTyping = latest.peerTyping;
  return {
    ...current,
    pages: [nextHead, ...rest],
  };
}
