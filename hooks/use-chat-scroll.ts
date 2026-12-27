"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/**
 * 聊天列表的滚动手感：
 * - 打开会话直接停在最新消息，不从顶部滑下来；
 * - 停在底部时，新消息、图片加载、键盘弹起都保持最后一条可见；
 * - 往上翻看历史时，新消息不把人拽回底部，只累计「N 条新消息」；
 * - 加载更早的消息后保持原来看的位置；滚到顶附近自动加载更早消息。
 */
export function useChatScroll({
  conversationId,
  messageIds,
  loading,
  lastIsOwnPending,
  onReachTop,
}: {
  conversationId: string;
  messageIds: string[];
  loading: boolean;
  /** 最后一条是自己刚发出的（发送中）；仅用于区分"落库确认"与"对方新消息" */
  lastIsOwnPending: boolean;
  onReachTop?: () => void;
}) {
  const scrollRef = useRef<HTMLElement | null>(null);
  const stickToBottomRef = useRef(true);
  const initializedRef = useRef("");
  const previousFirstRef = useRef<string | undefined>(undefined);
  const previousLastRef = useRef<string | undefined>(undefined);
  const previousOwnPendingRef = useRef(false);
  const olderAnchorRef = useRef<number | null>(null);
  const onReachTopRef = useRef(onReachTop);
  onReachTopRef.current = onReachTop;
  const [unseenCount, setUnseenCount] = useState(0);

  const scrollToBottom = useCallback(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, []);

  const beforeLoadOlder = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    olderAnchorRef.current = element.scrollHeight - element.scrollTop;
  }, []);

  const onScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const distance =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    const nearBottom = distance < 96;
    stickToBottomRef.current = nearBottom;
    if (nearBottom) setUnseenCount(0);
    // 调用方确认真的要加载更早消息时，再调用 beforeLoadOlder 记下位置
    if (element.scrollTop < 48) onReachTopRef.current?.();
  }, []);

  const jumpToLatest = useCallback(() => {
    stickToBottomRef.current = true;
    setUnseenCount(0);
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, []);

  /** 图片等媒体加载完成后高度变化：停在底部时继续贴底 */
  const onMediaLoad = useCallback(() => {
    if (stickToBottomRef.current) scrollToBottom();
  }, [scrollToBottom]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || loading) return;
    const first = messageIds[0];
    const last = messageIds[messageIds.length - 1];
    if (initializedRef.current !== conversationId) {
      initializedRef.current = conversationId;
      stickToBottomRef.current = true;
      olderAnchorRef.current = null;
      previousOwnPendingRef.current = false;
      setUnseenCount(0);
      scrollToBottom();
    } else if (first !== previousFirstRef.current && olderAnchorRef.current !== null) {
      element.scrollTop = element.scrollHeight - olderAnchorRef.current;
      olderAnchorRef.current = null;
    } else if (last !== previousLastRef.current) {
      if (stickToBottomRef.current) {
        scrollToBottom();
      } else if (previousOwnPendingRef.current && !lastIsOwnPending) {
        // 自己上传中的消息落库确认：不是"新消息"，不计未读pill。
      } else {
        const previousIndex = previousLastRef.current
          ? messageIds.lastIndexOf(previousLastRef.current)
          : -1;
        const added =
          previousIndex >= 0 ? messageIds.length - 1 - previousIndex : 1;
        setUnseenCount((count) => count + Math.max(1, added));
      }
    }
    previousOwnPendingRef.current = lastIsOwnPending;
    previousFirstRef.current = first;
    previousLastRef.current = last;
  }, [conversationId, messageIds, loading, lastIsOwnPending, scrollToBottom]);

  // 键盘弹起、窗口变化导致可视高度变小时，贴底的列表保持最后一条可见
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (stickToBottomRef.current) scrollToBottom();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [conversationId, scrollToBottom]);

  return {
    scrollRef,
    onScroll,
    onMediaLoad,
    unseenCount,
    jumpToLatest,
    beforeLoadOlder,
  };
}
