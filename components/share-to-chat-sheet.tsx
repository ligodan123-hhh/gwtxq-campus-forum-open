"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Link2, LoaderCircle, MessageCircle, Search, Send, Share2 } from "lucide-react";

import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { useMockShareBridge } from "@/hooks/mock-bridge";
import { apiRequest } from "@/lib/api-client";
import type { MessageContentCardViewModel } from "@/lib/message-center";
import { cn } from "@/lib/utils";

type SimpleConversation = {
  id: string;
  name: string;
  initials: string;
  tab: "dm" | "group";
  lastMessage: string;
};

type ApiConversation = {
  id: string;
  type: "dm" | "group";
  title: string;
  initials?: string;
  lastMessage?: string;
  targetUser?: { id: string; nickname: string; initials: string };
};

export function ShareToChatSheet({
  open,
  card,
  onClose,
}: {
  open: boolean;
  card: MessageContentCardViewModel | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mockShare = useMockShareBridge();
  const databaseBackend = useDatabaseBackend();
  const [keyword, setKeyword] = useState("");
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const idempotencyKeys = useRef(new Map<string, string>());

  useEffect(() => {
    if (!open) return;
    idempotencyKeys.current.clear();
    setSendingTo(null);
    setSentTo(null);
    setShareError("");
    setShareStatus("");
  }, [card?.contentId, open]);

  const apiConversations = useQuery({
    queryKey: ["conversations"],
    queryFn: () => apiRequest<ApiConversation[]>("/api/conversations"),
    enabled: open && databaseBackend,
  });

  const recentConversations = useMemo<SimpleConversation[]>(() => {
    if (databaseBackend && apiConversations.data) {
      return apiConversations.data.map((c) => ({
        id: c.id,
        name: c.title,
        initials: c.initials ?? c.title.slice(0, 1) ?? "聊",
        tab: c.type,
        lastMessage: c.lastMessage ?? "",
      }));
    }
    if (databaseBackend) return [];
    return mockShare?.conversations ?? [];
  }, [apiConversations.data, mockShare, databaseBackend]);

  const filteredConversations = useMemo(() => {
    const needle = keyword.trim().toLowerCase();
    const filtered = needle
      ? recentConversations.filter((c) => c.name.toLowerCase().includes(needle))
      : recentConversations;
    return filtered.slice(0, 8);
  }, [recentConversations, keyword]);

  async function handleShare(conversationId: string) {
    if (!card || sendingTo) return;
    setSendingTo(conversationId);
    setSentTo(null);
    setShareError("");
    setShareStatus("正在发送…");
    try {
      if (!databaseBackend) {
        mockShare?.share(conversationId, card);
      } else {
        const key = `${card.contentId}:${conversationId}`;
        let idempotencyKey = idempotencyKeys.current.get(key);
        if (!idempotencyKey) {
          idempotencyKey = `content-share:${card.contentId}:${conversationId}:${crypto.randomUUID()}`;
          idempotencyKeys.current.set(key, idempotencyKey);
        }
        await apiRequest(`/api/conversations/${conversationId}/messages`, {
          method: "POST",
          body: JSON.stringify({
            body: card.title,
            contentCard: card,
            idempotencyKey,
          }),
        });
      }
      setSentTo(conversationId);
      setShareStatus("已发送，正在打开聊天…");
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      requestAnimationFrame(() => {
        onClose();
        router.push(`/messages?mode=chat&conversation=${conversationId}`);
      });
    } catch (error) {
      setShareError(error instanceof Error ? error.message : "分享失败，请稍后重试。");
      setShareStatus("");
      setSendingTo(null);
    }
  }

  async function handleCopyLink() {
    if (!card) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${card.href}`);
      setCopied(true);
      setShareError("");
      setShareStatus("链接已复制，可以粘贴发送。");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
      setShareStatus("");
      setShareError("复制失败，请检查浏览器剪贴板权限后重试。");
    }
  }

  async function handleSystemShare() {
    if (!card) return;
    const url = `${window.location.origin}${card.href}`;
    if (!navigator.share) {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: `${card.title} - 校园同学圈`,
        text: card.summary,
        url,
      });
      setShareError("");
      setShareStatus("系统分享已完成。");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setShareError("系统分享暂时不可用，可以复制链接后发送。");
    }
  }

  return (
    <MockSheet
      open={open}
      title="分享内容"
      description="发到站内聊天，或通过系统分享和链接继续传播。"
      onClose={() => {
        setSentTo(null);
        setSendingTo(null);
        setKeyword("");
        setShareError("");
        setShareStatus("");
        onClose();
      }}
    >
      <div className="flex flex-col gap-3">
        {/* 内容预览 */}
        {card ? (
          <div className="flex items-start gap-2.5 rounded-[12px] border border-border/40 bg-secondary/30 p-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary text-[10px] font-bold">
              分享
            </span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 text-[13px] font-semibold text-foreground">{card.title}</p>
              <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{card.summary}</p>
            </div>
          </div>
        ) : null}

        {/* 搜索 */}
        <label className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={keyword}
            placeholder="搜索聊天"
            className="h-10 rounded-[12px] border-border/50 bg-secondary/40 pl-9 text-[13px]"
            onChange={(e) => setKeyword(e.target.value)}
          />
        </label>

        {/* 最近会话 */}
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
          <MessageCircle className="size-3.5" />
          最近聊天
        </div>
        {databaseBackend && apiConversations.isLoading ? (
          <div className="grid gap-1.5" aria-label="正在读取最近聊天">
            {[0, 1, 2].map((item) => (
              <div key={item} className="flex items-center gap-2.5 rounded-[12px] border border-border/40 bg-card p-2.5">
                <span className="size-9 animate-pulse rounded-full bg-secondary" />
                <span className="h-9 flex-1 animate-pulse rounded-[9px] bg-secondary/70" />
              </div>
            ))}
          </div>
        ) : databaseBackend && apiConversations.isError ? (
          <div className="rounded-[12px] border border-destructive/25 bg-destructive/5 p-4 text-center">
            <p className="text-xs text-destructive">最近聊天加载失败，请重试。</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void apiConversations.refetch()}>
              重新加载
            </Button>
          </div>
        ) : filteredConversations.length ? (
          <ul className="grid gap-1.5">
            {filteredConversations.map((conversation) => {
              const isGroup = conversation.tab === "group";
              const sent = sentTo === conversation.id;
              return (
                <li key={conversation.id}>
                  <button
                    type="button"
                    className="tap-feedback flex w-full items-center gap-2.5 rounded-[12px] border border-border/40 bg-card p-2.5 text-left transition hover:bg-secondary/40"
                    onClick={() => handleShare(conversation.id)}
                    disabled={Boolean(sendingTo)}
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary"
                    >
                      {conversation.initials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-[13px] font-semibold text-foreground">{conversation.name}</p>
                      <p className="line-clamp-1 text-[11px] text-muted-foreground">
                        {isGroup ? "群聊" : "私聊"} · {conversation.lastMessage || "还没有消息"}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-full",
                        sent ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
                      )}
                    >
                      {sendingTo === conversation.id && !sent ? (
                        <LoaderCircle className="size-4 animate-spin" />
                      ) : sent ? (
                        <Check className="size-4" />
                      ) : (
                        <Send className="size-4" />
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="rounded-[12px] border border-dashed border-border/50 bg-card/50 p-5 text-center text-[12px] text-muted-foreground">
            没有匹配的聊天，先去消息中心发起会话吧。
          </div>
        )}
        {shareError ? (
          <p role="alert" className="rounded-[12px] bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {shareError}
          </p>
        ) : null}
        <p aria-live="polite" role="status" className="min-h-4 text-xs text-primary">
          {shareStatus}
        </p>

        {/* 其他操作 */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-[12px] border-border/50 bg-card text-[12px] font-semibold"
            onClick={handleCopyLink}
          >
            {copied ? <Check className="size-4 text-primary" /> : <Link2 className="size-4" />}
            {copied ? "已复制" : "复制链接"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-[12px] border-border/50 bg-card text-[12px] font-semibold"
            onClick={() => void handleSystemShare()}
          >
            <Share2 className="size-4" />
            系统分享
          </Button>
        </div>
      </div>
    </MockSheet>
  );
}
