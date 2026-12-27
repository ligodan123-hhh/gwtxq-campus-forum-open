"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, Search } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { ThemeSwitcher } from "@/components/theme-switcher";
import { MediaImage } from "@/components/media-image";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { apiRequest } from "@/lib/api-client";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { clearNavigationMemory } from "@/lib/navigation-prefetch";
import { mediaImageSrc } from "@/lib/media-variants";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

/** 顶栏副标题：今天是周几、几月几号（按北京时间） */
function CampusDateLine() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekdayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return (
    <span suppressHydrationWarning className="num text-[12px] font-semibold leading-4 tracking-[0.02em] text-muted-foreground">
      {WEEKDAYS[weekdayIndex] ?? ""} {get("month")}.{get("day")} · 校园社区
    </span>
  );
}

export type HeaderProfile = {
  nickname: string;
  initials: string;
  handle: string;
  avatarMediaId?: string;
};

// Production/DB mode sources the viewer profile from the bootstrap query.
// This light fallback keeps the header renderable before bootstrap resolves,
// without pulling the mock seed store into the production bundle.
const HEADER_FALLBACK_PROFILE: HeaderProfile = {
  nickname: "",
  initials: "",
  handle: "",
  avatarMediaId: undefined,
};

const MockHeaderProfile = dynamic(
  () => import("@/components/mock-top-header").then((module) => module.MockHeaderProfile),
  { ssr: false },
);

export function TopHeader() {
  const databaseBackend = useDatabaseBackend();
  const [localProfile, setLocalProfile] = useState<HeaderProfile>();

  // Loading local profile data must not replace the interactive header and
  // discard a menu that the viewer has already opened.
  return (
    <>
      <TopHeaderView localProfile={databaseBackend ? undefined : localProfile} />
      {databaseBackend ? null : <MockHeaderProfile onProfileChange={setLocalProfile} />}
    </>
  );
}

export function TopHeaderView({ localProfile }: { localProfile?: HeaderProfile } = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const databaseBackend = useDatabaseBackend();
  const bootstrap = useAppBootstrap();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const bootstrapViewer = bootstrap.data?.viewer;
  const currentUser: HeaderProfile = localProfile ?? (bootstrapViewer
    ? {
        nickname: bootstrapViewer.nickname,
        initials: bootstrapViewer.initials,
        handle: bootstrapViewer.handle,
        avatarMediaId: bootstrapViewer.avatarMediaId ?? undefined,
      }
    : HEADER_FALLBACK_PROFILE);
  const avatarUrl = localProfile ? undefined : bootstrapViewer?.avatarUrl ?? undefined;
  const localAvatarMediaId = localProfile?.avatarMediaId ?? bootstrapViewer?.avatarMediaId ?? undefined;

  const handleLogout = async () => {
    if (databaseBackend) {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } else {
      // Local/mock mode: lazy-load the mock logout helper.
      await import("@/lib/mock-data")
        .then(({ logoutUser }) => logoutUser())
        .catch(() => undefined);
    }
    queryClient.clear();
    clearNavigationMemory();
    window.location.href = "/login";
  };

  useEffect(() => {
    if (!showUserMenu) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowUserMenu(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [showUserMenu]);

  return (
    <header className="frosted-nav sticky top-0 z-40 border-x-0 border-b border-t-0 transition-colors duration-200">
      <div className="mx-auto flex h-[60px] w-full max-w-[520px] items-center gap-2 pl-4 pr-2 sm:px-5">
        <Link href="/" prefetch={false} aria-label="校园同学圈首页" className="tap-feedback flex min-w-0 flex-col justify-center rounded-[12px]">
          <span className="flex items-center gap-1.5 text-[20px] font-black leading-6 tracking-[-0.01em] text-foreground">
            校园同学圈
            <span aria-hidden className="-mt-2.5 size-1.5 rounded-full bg-sun" />
          </span>
          <CampusDateLine />
        </Link>

        <div className="ml-auto flex shrink-0 items-center">
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="press size-11 rounded-full text-foreground hover:bg-secondary"
          >
            <Link href="/download" prefetch={false} aria-label="下载 App">
              <Download className="size-[21px]" strokeWidth={1.8} />
            </Link>
          </Button>
          <Button
            asChild
            variant="ghost"
            size="icon"
            aria-label="搜索内容"
            className="press size-11 rounded-full text-foreground hover:bg-secondary"
          >
            <Link href="/search" prefetch={false}>
              <Search className="size-[21px]" strokeWidth={1.8} />
            </Link>
          </Button>
          <div className="hidden sm:block">
            <ThemeSwitcher />
          </div>
          <div className="relative">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="用户菜单"
              aria-expanded={showUserMenu}
              aria-controls="top-header-user-menu"
              className="press size-11 rounded-full p-1.5 hover:bg-secondary"
              onClick={() => setShowUserMenu(!showUserMenu)}
            >
              <span className="flex size-8 items-center justify-center overflow-hidden rounded-full bg-primary text-primary-foreground">
              {databaseBackend && bootstrap.isLoading ? (
                <span className="size-full animate-pulse rounded-full bg-secondary" />
              ) : avatarUrl ? (
                <Image src={mediaImageSrc(avatarUrl, "avatar_96") ?? avatarUrl} width={96} height={96} decoding="async" alt={`${currentUser.nickname}的头像`} className="size-full rounded-full object-cover" />
              ) : localAvatarMediaId ? (
                <MediaImage assetId={localAvatarMediaId} alt={`${currentUser.nickname}的头像`} className="size-full rounded-full" />
              ) : (
                <span className="text-[14px] font-bold">{currentUser.initials}</span>
              )}
              </span>
            </Button>
            {showUserMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowUserMenu(false)}
                />
                <div id="top-header-user-menu" role="menu" aria-label="账号操作" className="absolute right-0 top-full z-50 mt-2 w-56 rounded-[18px] border border-border/60 bg-card/95 p-2 shadow-xl backdrop-blur-md">
                  <div className="flex items-center gap-3 px-3 py-2">
                    <span className="flex size-10 items-center justify-center overflow-hidden rounded-full bg-secondary text-sm font-bold">
                      {avatarUrl ? (
                        <Image src={mediaImageSrc(avatarUrl, "avatar_96") ?? avatarUrl} width={96} height={96} loading="lazy" decoding="async" alt={`${currentUser.nickname}的头像`} className="size-full object-cover" />
                      ) : localAvatarMediaId ? (
                        <MediaImage assetId={localAvatarMediaId} alt={`${currentUser.nickname}的头像`} className="size-full rounded-full" />
                      ) : currentUser.initials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{currentUser.nickname}</p>
                      <p className="truncate text-xs text-muted-foreground">{currentUser.handle}</p>
                    </div>
                  </div>
                  <div className="my-1 h-px bg-border/60" />
                  <Link
                    role="menuitem"
                    href="/download"
                    prefetch={false}
                    className="tap-feedback flex min-h-11 w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-sm transition-colors hover:bg-secondary/50"
                  >
                    <Download className="size-4 text-primary" />
                    下载 App
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="tap-feedback flex min-h-11 w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-sm transition-colors hover:bg-secondary/50"
                    onClick={() => {
                      setShowUserMenu(false);
                      router.push("/me");
                    }}
                  >
                    我的主页
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="tap-feedback flex min-h-11 w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-sm transition-colors hover:bg-secondary/50"
                    onClick={() => {
                      setShowUserMenu(false);
                      router.push("/settings");
                    }}
                  >
                    设置
                  </button>
                  <div className="my-1 h-px bg-border/60" />
                  <button
                    type="button"
                    role="menuitem"
                    className="tap-feedback flex min-h-11 w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-sm text-destructive transition-colors hover:bg-destructive/10"
                    onClick={() => void handleLogout()}
                  >
                    退出登录
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
