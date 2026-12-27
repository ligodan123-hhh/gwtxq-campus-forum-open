"use client";

import { useMemo, useState } from "react";
import {
  LoaderCircle,
  MessageCircle,
  MoreHorizontal,
  Pin,
  PinOff,
  Search,
  Users,
} from "lucide-react";

import { IdentityMark } from "@/components/identity-mark";
import { RemoteAvatar } from "@/components/remote-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  filterNetworkContacts,
  type NetworkContactViewModel,
} from "@/lib/network";
import { cn } from "@/lib/utils";

function ContactRow({
  item,
  busy,
  onOpen,
  onTogglePin,
  onEditRemark,
}: {
  item: NetworkContactViewModel;
  busy: boolean;
  onOpen: (item: NetworkContactViewModel) => void;
  onTogglePin: (item: NetworkContactViewModel) => void;
  onEditRemark: (item: NetworkContactViewModel) => void;
}) {
  return (
    <article className="relative flex min-h-[76px] min-w-0 items-center gap-2 border-b border-border/45 px-3.5 last:border-b-0">
      <button
        type="button"
        className="tap-feedback flex min-w-0 flex-1 items-center gap-3 rounded-[14px] py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45"
        aria-label={`打开与${item.displayName}的聊天`}
        disabled={busy}
        onClick={() => onOpen(item)}
      >
        <RemoteAvatar
          url={item.avatarUrl}
          initials={item.initials}
          name={item.nickname}
          className="size-12"
        />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <strong className="truncate text-[14px] font-bold">
              {item.displayName}
            </strong>
            <IdentityMark
              status={item.identityStatus}
              identity={item.identityMark}
              variant="icon"
              interactive={false}
            />
            {item.pinned ? (
              <Pin
                aria-label="置顶联系人"
                className="size-3.5 shrink-0 fill-primary/15 text-primary"
              />
            ) : null}
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
            @{item.handle}
            {item.remarkName ? ` · 当前昵称：${item.nickname}` : ""}
          </span>
          <span className="mt-1 block truncate text-[11px] text-foreground/55">
            {item.relationship === "mutual" ? "互相关注" : "你关注的同学"}
            {item.bio ? ` · ${item.bio}` : ""}
          </span>
          </span>
      </button>

      <div className="flex shrink-0 items-center gap-0.5">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={item.pinned ? `取消置顶${item.displayName}` : `置顶${item.displayName}`}
          aria-pressed={item.pinned}
          className={cn("size-10 rounded-full", item.pinned && "text-primary")}
          disabled={busy}
          onClick={() => onTogglePin(item)}
        >
          {item.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={`设置${item.displayName}的备注`}
          className="size-10 rounded-full text-muted-foreground"
          disabled={busy}
          onClick={() => onEditRemark(item)}
        >
          <MoreHorizontal className="size-4.5" />
        </Button>
      </div>
    </article>
  );
}

function ContactGroup({
  label,
  items,
  pendingId,
  onOpen,
  onTogglePin,
  onEditRemark,
}: {
  label: string;
  items: NetworkContactViewModel[];
  pendingId: string | null;
  onOpen: (item: NetworkContactViewModel) => void;
  onTogglePin: (item: NetworkContactViewModel) => void;
  onEditRemark: (item: NetworkContactViewModel) => void;
}) {
  if (!items.length) return null;
  return (
    <section aria-label={label} className="grid gap-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[12px] font-bold text-foreground/65">{label}</h2>
        <span className="text-[10px] tabular-nums text-muted-foreground">
          {items.length} 人
        </span>
      </div>
      <div className="overflow-hidden rounded-[20px] bg-card shadow-[var(--card-shadow)]">
        {items.map((item) => (
          <ContactRow
            key={item.userId}
            item={item}
            busy={pendingId === item.userId}
            onOpen={onOpen}
            onTogglePin={onTogglePin}
            onEditRemark={onEditRemark}
          />
        ))}
      </div>
    </section>
  );
}

export function ContactDirectory({
  items,
  loading = false,
  error = "",
  pendingId = null,
  onRetry,
  onOpen,
  onTogglePin,
  onEditRemark,
}: {
  items: NetworkContactViewModel[];
  loading?: boolean;
  error?: string;
  pendingId?: string | null;
  onRetry?: () => void;
  onOpen: (item: NetworkContactViewModel) => void;
  onTogglePin: (item: NetworkContactViewModel) => void;
  onEditRemark: (item: NetworkContactViewModel) => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(
    () => filterNetworkContacts(items, query),
    [items, query],
  );
  const pinned = filtered.filter((item) => item.pinned);
  const regular = filtered.filter((item) => !item.pinned);

  return (
    <section className="grid gap-4" data-testid="contact-directory">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          aria-label="搜索联系人"
          placeholder="搜索备注、昵称或用户名"
          className="h-12 rounded-full border-border/70 bg-secondary/40 pl-11 text-[15px]"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      <div className="flex min-h-7 items-center justify-between gap-3 px-1 text-[11px] text-muted-foreground">
        <span>置顶优先，其余按姓名拼音排序</span>
        <span className="shrink-0 tabular-nums">{items.length} 位联系人</span>
      </div>

      {loading ? (
        <div className="grid place-items-center gap-2 rounded-[20px] bg-card py-12 text-sm text-muted-foreground">
          <LoaderCircle className="size-5 animate-spin text-primary" />
          正在整理联系人
        </div>
      ) : error ? (
        <div className="rounded-[20px] bg-card px-5 py-8 text-center shadow-[var(--card-shadow)]">
          <p className="text-sm font-semibold text-destructive">{error}</p>
          {onRetry ? (
            <Button variant="outline" className="mt-3 rounded-[12px]" onClick={onRetry}>
              重新加载
            </Button>
          ) : null}
        </div>
      ) : filtered.length ? (
        <div className="grid gap-4">
          <ContactGroup
            label="置顶联系人"
            items={pinned}
            pendingId={pendingId}
            onOpen={onOpen}
            onTogglePin={onTogglePin}
            onEditRemark={onEditRemark}
          />
          <ContactGroup
            label={pinned.length ? "全部联系人" : "联系人"}
            items={regular}
            pendingId={pendingId}
            onOpen={onOpen}
            onTogglePin={onTogglePin}
            onEditRemark={onEditRemark}
          />
        </div>
      ) : (
        <div className="rounded-[20px] bg-card px-6 py-12 text-center shadow-[var(--card-shadow)]">
          <span className="mx-auto flex size-14 items-center justify-center rounded-[18px] bg-secondary text-muted-foreground">
            <Users className="size-6" />
          </span>
          <p className="mt-3 text-sm font-bold">
            {query.trim() ? "没有匹配的联系人" : "还没有联系人"}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {query.trim()
              ? "试试昵称、用户名或你设置的备注。"
              : "关注同学后，他们会出现在这里。"}
          </p>
        </div>
      )}

      {pendingId ? (
        <span className="sr-only" role="status">
          正在更新联系人
        </span>
      ) : null}
    </section>
  );
}
