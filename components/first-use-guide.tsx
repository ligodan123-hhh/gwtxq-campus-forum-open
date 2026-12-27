"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  CircleDot,
  ChevronDown,
  HandHeart,
  Search,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { cn } from "@/lib/utils";

const GUIDE_VERSION = "v1";

const guideItems = [
  { href: "/", label: "校园动态", detail: "看看同学此刻在聊什么", icon: Sparkles },
  { href: "/circles", label: "兴趣圈子", detail: "加入感兴趣的小社区", icon: CircleDot },
  { href: "/search", label: "搜索", detail: "找内容、同学和圈子", icon: Search },
  { href: "/me", label: "完善主页", detail: "让同学更快认识你", icon: UserRound },
  { href: "/settings/verification", label: "校园认证", detail: "可选，增强身份可信度", icon: BadgeCheck },
  { href: "/circles", label: "搭子与互助", detail: "发起或响应校园协作", icon: HandHeart },
] as const;

function DatabaseFirstUseGuide() {
  const bootstrap = useAppBootstrap();
  return (
    <FirstUseGuideView
      viewerId={bootstrap.data?.viewer?.id ?? null}
      authenticated={bootstrap.data?.authenticated === true}
    />
  );
}

function FirstUseGuideView({
  viewerId,
  authenticated,
}: {
  viewerId: string | null;
  authenticated: boolean;
}) {
  const storageKey = useMemo(
    () => (viewerId ? `gdufs-first-use-guide:${GUIDE_VERSION}:${viewerId}` : null),
    [viewerId],
  );
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!authenticated || !storageKey) {
      setVisible(false);
      return;
    }
    setVisible(localStorage.getItem(storageKey) !== "dismissed");
  }, [authenticated, storageKey]);

  if (!visible || !storageKey) return null;

  return (
    <section
      data-testid="first-use-guide"
      aria-labelledby="first-use-guide-title"
      className="theme-card overflow-hidden rounded-[16px] border border-primary/15 bg-primary/5"
    >
      <div className="flex items-center gap-1 px-3">
        <button
          type="button"
          aria-label={expanded ? "收起新手指南" : "展开新手指南"}
          aria-expanded={expanded}
          aria-controls="first-use-guide-content"
          className="tap-feedback flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onClick={() => setExpanded((value) => !value)}
        >
          <Sparkles className="size-4 shrink-0 text-primary" />
          <span id="first-use-guide-title" className="min-w-0 flex-1">第一次来？从这里认识同学圈</span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground", expanded && "rotate-180")} />
        </button>
      <button
        type="button"
        aria-label="关闭新手指南"
        className="tap-feedback grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        onClick={() => {
          localStorage.setItem(storageKey, "dismissed");
          setVisible(false);
        }}
      >
        <X className="size-4" />
      </button>
      </div>
      <div id="first-use-guide-content" hidden={!expanded} className="px-3 pb-3">
        <p className="text-[12px] leading-5 text-muted-foreground">
          普通账号即可浏览、发布、互动和私信；校园认证是可选的可信身份。
        </p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {guideItems.map(({ href, label, detail, icon: Icon }) => (
          <Link
            key={label}
            href={href}
            prefetch={false}
            className="tap-feedback min-w-0 rounded-[14px] border border-border/55 bg-background/75 p-3 hover:border-primary/30 hover:bg-background"
          >
            <span className="flex items-center gap-2 text-[12px] font-extrabold">
              <Icon className="size-4 shrink-0 text-primary" />
              <span className="truncate">{label}</span>
            </span>
            <span className="mt-1 block text-[10px] leading-4 text-muted-foreground">
              {detail}
            </span>
          </Link>
        ))}
      </div>
      </div>
    </section>
  );
}

export function FirstUseGuide() {
  const databaseBackend = useDatabaseBackend();
  return databaseBackend ? (
    <DatabaseFirstUseGuide />
  ) : (
    <FirstUseGuideView viewerId="mock-viewer" authenticated />
  );
}
