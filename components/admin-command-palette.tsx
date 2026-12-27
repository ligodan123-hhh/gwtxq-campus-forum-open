"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search, X } from "lucide-react";

import { apiRequest } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { CircleAvatar } from "@/components/circle-avatar";
import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";

const OPEN_EVENT = "gdufs:admin-command-open";

export function openAdminCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

type AdminCommandResult = {
  key: string;
  kind: string;
  title: string;
  subtitle: string;
  route: string;
  score: number;
  avatarUrl?: string | null;
};

const kindLabels: Record<string, string> = {
  action: "功能",
  user: "用户",
  post: "内容",
  circle: "圈子",
  case: "案件",
  appeal: "申诉",
  verification: "认证",
  place: "地点",
  setting: "设置",
};

export function AdminCommandPalette() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  usePageScrollLock(open && mounted);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 160);
    return () => window.clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    }
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);
  useEffect(() => {
    if (!open) setQuery("");
    setSelectedIndex(0);
  }, [open, debouncedQuery]);

  const result = useQuery({
    queryKey: ["admin", "command-search", debouncedQuery],
    queryFn: () =>
      apiRequest<{ items: AdminCommandResult[] }>(
        `/api/admin/command-search?q=${encodeURIComponent(debouncedQuery)}`,
      ),
    enabled: open,
    staleTime: 10_000,
  });
  const items = useMemo(() => result.data?.items ?? [], [result.data?.items]);

  function navigate(item: AdminCommandResult) {
    setOpen(false);
    router.push(item.route);
  }

  if (!mounted || !open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center bg-slate-950/30 px-3 pt-[max(7vh,24px)] backdrop-blur-[3px]"
      onClick={() => setOpen(false)}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="后台全局搜索"
        className="w-full max-w-[680px] overflow-hidden rounded-[20px] border border-slate-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setSelectedIndex((current) =>
              items.length ? (current + 1) % items.length : 0,
            );
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setSelectedIndex((current) =>
              items.length ? (current - 1 + items.length) % items.length : 0,
            );
          } else if (event.key === "Enter" && items[selectedIndex]) {
            event.preventDefault();
            navigate(items[selectedIndex]);
          }
        }}
      >
        <div className="flex min-h-16 items-center gap-3 border-b border-slate-200 px-4">
          <Search className="size-5 shrink-0 text-primary" />
          <input
            autoFocus
            value={query}
            aria-label="搜索后台功能与对象"
            placeholder="搜索用户、内容、案件、认证或后台功能…"
            className="min-h-12 min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-400"
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            type="button"
            aria-label="关闭全局搜索"
            className="grid size-11 shrink-0 place-items-center rounded-[12px] text-slate-500 hover:bg-slate-100"
            onClick={() => setOpen(false)}
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="max-h-[min(68dvh,620px)] overflow-y-auto overscroll-contain p-2 [-webkit-overflow-scrolling:touch]">
          {result.isLoading ? (
            <div className="space-y-2 p-2" aria-label="正在搜索">
              {[0, 1, 2].map((item) => (
                <div key={item} className="h-16 animate-pulse rounded-[13px] bg-slate-100" />
              ))}
            </div>
          ) : result.isError ? (
            <p className="px-4 py-10 text-center text-sm text-red-600">
              全局搜索暂时不可用，请稍后重试。
            </p>
          ) : items.length ? (
            <div role="listbox" aria-label="后台搜索结果" className="grid gap-1">
              {items.map((item, index) => (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={selectedIndex === index}
                  className={cn(
                    "flex min-h-16 w-full items-center gap-3 rounded-[13px] px-3 py-2.5 text-left",
                    selectedIndex === index
                      ? "bg-primary/8 text-slate-950"
                      : "text-slate-700 hover:bg-slate-50",
                  )}
                  onMouseEnter={() => setSelectedIndex(index)}
                  onClick={() => navigate(item)}
                >
                  {item.kind === "circle" ? (
                    <CircleAvatar
                      name={item.title}
                      avatarUrl={item.avatarUrl}
                      className="size-10 rounded-[11px] border-slate-200 bg-cyan-50 text-[9px] text-cyan-700"
                    />
                  ) : (
                    <span className="grid size-10 shrink-0 place-items-center rounded-[11px] bg-slate-100 text-[11px] font-black text-slate-500">
                      {kindLabels[item.kind] ?? "结果"}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{item.title}</strong>
                    <span className="mt-1 block truncate text-xs text-slate-500">
                      {item.subtitle}
                    </span>
                  </span>
                  {selectedIndex === index ? (
                    <CornerDownLeft className="size-4 shrink-0 text-primary" />
                  ) : null}
                </button>
              ))}
            </div>
          ) : (
            <p className="px-4 py-10 text-center text-sm text-slate-500">
              没有找到当前账号有权限查看的结果。
            </p>
          )}
        </div>
        <footer className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5 text-[11px] text-slate-400">
          <span>↑↓ 选择 · Enter 打开 · Esc 关闭</span>
          <span>仅显示当前角色可访问的对象</span>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
