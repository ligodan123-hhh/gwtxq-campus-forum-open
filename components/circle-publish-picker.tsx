"use client";

import Link from "next/link";
import { Check, ChevronDown, Search, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";

import { MockSheet } from "@/components/mock-sheet";
import { Input } from "@/components/ui/input";
import type { CirclePublishTarget } from "@/lib/circle-publishing";
import { cn } from "@/lib/utils";
import { CircleAvatar } from "@/components/circle-avatar";

export function CirclePublishPicker({
  targets,
  selectedId,
  blockedCircleName,
  loading = false,
  onSelect,
}: {
  targets: CirclePublishTarget[];
  selectedId: string;
  blockedCircleName?: string;
  loading?: boolean;
  onSelect: (target: CirclePublishTarget) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = targets.find((target) => target.id === selectedId);
  const visibleTargets = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("zh-CN");
    if (!normalized) return targets;
    return targets.filter((target) =>
      `${target.name} ${target.description}`.toLocaleLowerCase("zh-CN").includes(normalized),
    );
  }, [query, targets]);
  const owned = visibleTargets.filter((target) => target.owned);
  const joined = visibleTargets.filter((target) => !target.owned);

  function choose(target: CirclePublishTarget) {
    onSelect(target);
    setOpen(false);
    setQuery("");
  }

  return (
    <>
      <section className="grid gap-2">
        <p className="text-sm font-semibold">发布到</p>
        {blockedCircleName && !selected ? (
          <div className="rounded-[18px] border border-amber-500/30 bg-amber-500/10 p-3.5">
            <p className="text-sm font-bold text-amber-800 dark:text-amber-200">暂时不能发布到「{blockedCircleName}」</p>
            <p className="mt-1 text-xs leading-5 text-amber-800/80 dark:text-amber-100/80">请先加入圈子，加入后即可发布内容并进入圈子群聊。</p>
          </div>
        ) : null}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          className="tap-feedback flex min-h-14 w-full min-w-0 items-center gap-3 rounded-[18px] border border-border/65 bg-card px-3.5 text-left shadow-sm disabled:cursor-not-allowed disabled:opacity-65"
          disabled={loading || targets.length === 0}
          onClick={() => setOpen(true)}
        >
          {selected ? (
            <CircleAvatar
              name={selected.name}
              avatarMediaId={selected.avatarMediaId}
              avatarUrl={selected.avatarUrl}
              className="size-10"
            />
          ) : (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[14px] bg-primary/10 text-primary">
              <UsersRound className="size-5" />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold text-muted-foreground">{loading ? "正在读取圈子" : "发布到"}</span>
            <span className="mt-0.5 block truncate text-sm font-black">{selected?.name ?? (targets.length ? "选择一个圈子" : "还没有可发布的圈子")}</span>
            {selected ? <span className="mt-0.5 block text-[11px] text-muted-foreground">我的角色 · {selected.role}</span> : null}
          </span>
          {targets.length ? <ChevronDown className="size-4 shrink-0 text-muted-foreground" /> : null}
        </button>
        {!loading && targets.length === 0 ? (
          <p className="text-xs leading-5 text-muted-foreground">
            加入或创建圈子后才能发布圈内内容。<Link href="/circles?tab=discover" className="ml-1 font-semibold text-primary">去发现圈子</Link>
          </p>
        ) : null}
      </section>

      <MockSheet
        open={open}
        title="选择发布圈子"
        description="这里只显示你创建或已经加入的圈子。"
        onClose={() => {
          setOpen(false);
          setQuery("");
        }}
      >
        <div className="grid gap-5">
          {targets.length > 6 ? (
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                aria-label="搜索可发布圈子"
                placeholder="搜索圈子名称"
                className="h-11 rounded-[14px] pl-10"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          ) : null}

          {[{ title: "我创建的", items: owned }, { title: "我加入的", items: joined }].map((group) =>
            group.items.length ? (
              <section key={group.title} className="grid gap-2">
                <p className="px-1 text-xs font-bold text-muted-foreground">{group.title}</p>
                <div className="grid gap-2">
                  {group.items.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      aria-pressed={target.id === selectedId}
                      className={cn(
                        "tap-feedback flex min-h-16 min-w-0 items-center gap-3 rounded-[16px] border px-3.5 text-left",
                        target.id === selectedId
                          ? "border-primary bg-primary/8 text-primary"
                          : "border-border/65 bg-card text-foreground",
                      )}
                      onClick={() => choose(target)}
                    >
                      <CircleAvatar
                        name={target.name}
                        avatarMediaId={target.avatarMediaId}
                        avatarUrl={target.avatarUrl}
                        className="size-11 rounded-[13px]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-black">{target.name}</span>
                        <span className="mt-1 line-clamp-1 text-xs text-muted-foreground">{target.role} · {target.description}</span>
                      </span>
                      {target.id === selectedId ? <Check className="size-5 shrink-0" /> : null}
                    </button>
                  ))}
                </div>
              </section>
            ) : null,
          )}

          {!visibleTargets.length ? (
            <div className="rounded-[18px] bg-secondary/40 p-5 text-center">
              <p className="text-sm font-bold">没有找到匹配圈子</p>
              <p className="mt-1 text-xs text-muted-foreground">换个圈子名称试试。</p>
            </div>
          ) : null}
        </div>
      </MockSheet>
    </>
  );
}
