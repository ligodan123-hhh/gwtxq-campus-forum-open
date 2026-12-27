"use client";

import Link, { useLinkStatus } from "next/link";
import { Home, MessageCircle, Plus, UserRound, UsersRound } from "lucide-react";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useUnreadSummary } from "@/hooks/use-unread-summary";
import { formatUnreadCount } from "@/lib/unread-summary";
import { cn } from "@/lib/utils";
import { prefetchCoreRouteData } from "@/lib/core-navigation-cache";
import { useDatabaseBackend } from "@/components/server-state-provider";
import {
  canPrefetchOnCurrentNetwork,
  markRoutePrefetchRequested,
  markRoutePrefetched,
  restoreCoreRouteScroll,
  saveCoreRouteScroll,
} from "@/lib/navigation-prefetch";

const tabs = [
  { href: "/", label: "大厅", icon: Home },
  { href: "/circles", label: "圈子", icon: UsersRound },
  { href: "/post/new?from=%2F", label: "发布", icon: Plus, primary: true },
  { href: "/messages", label: "消息", icon: MessageCircle },
  { href: "/me", label: "我的", icon: UserRound },
];

function isActive(pathname: string, href: string) {
  const cleanHref = href.split("?")[0] || href;
  if (href === "/") {
    return pathname === "/";
  }

  return pathname === cleanHref || pathname.startsWith(`${cleanHref}/`);
}

function NavigationPendingHint({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  return (
    <span
      data-navigation-pending={pending ? "true" : undefined}
      className={cn(
        "pointer-events-none absolute inset-0 rounded-full ring-2 ring-primary/0 transition",
        pending && "animate-pulse ring-primary/45",
      )}
    >
      {pending ? <span className="sr-only">正在打开{label}</span> : null}
    </span>
  );
}

export function BottomTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const databaseBackend = useDatabaseBackend();
  const warmingRef = useRef(new Set<string>());
  const { summary: unreadSummary } = useUnreadSummary();
  const hiddenRoutes = ["/post/new", "/settings", "/posts"];
  const hidden = hiddenRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));

  const prefetchLikelyRoute = useCallback((href: string) => {
    if (!canPrefetchOnCurrentNetwork()) return;
    if (isActive(pathname, href) || warmingRef.current.has(href)) return;
    warmingRef.current.add(href);
    markRoutePrefetchRequested(href);
    router.prefetch(href);
    if (!databaseBackend) return;
    void prefetchCoreRouteData(queryClient, href)
      .then((dataWarm) => {
        if (dataWarm) markRoutePrefetched(href);
      })
      .catch(() => warmingRef.current.delete(href));
  }, [databaseBackend, pathname, queryClient, router]);

  useEffect(() => restoreCoreRouteScroll(pathname), [pathname]);

  useEffect(() => {
    const save = () => saveCoreRouteScroll(pathname);
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [pathname]);

  if (hidden) {
    return null;
  }

  return (
    <nav
      aria-label="底部导航"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div className="mx-auto grid h-[64px] w-full max-w-[520px] grid-cols-5 items-center">
        {tabs.map((tab) => {
          const active = isActive(pathname, tab.href);
          const unreadLabel = tab.href === "/messages" ? formatUnreadCount(unreadSummary.total) : "";

          if (tab.primary) {
            return (
              <div key={tab.href} className="flex justify-center">
                <Link
                  href={tab.href}
                  prefetch={false}
                  aria-label={tab.label}
                  onClick={() => saveCoreRouteScroll(pathname)}
                  onPointerEnter={() => prefetchLikelyRoute(tab.href)}
                  onTouchStart={() => prefetchLikelyRoute(tab.href)}
                  className="press relative -mt-6 flex size-[54px] items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_0_0_5px_hsl(var(--background)),0_8px_18px_hsl(var(--primary)/0.35)]"
                >
                  <NavigationPendingHint label={tab.label} />
                  <tab.icon className="size-6" strokeWidth={2.4} />
                </Link>
              </div>
            );
          }

          return (
            <Link
              key={tab.href}
              href={tab.href}
              prefetch={false}
              onClick={() => saveCoreRouteScroll(pathname)}
              onPointerEnter={() => prefetchLikelyRoute(tab.href)}
              onTouchStart={() => prefetchLikelyRoute(tab.href)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "press flex h-full min-w-0 flex-col items-center justify-center gap-0.5 text-[11px] text-muted-foreground",
                active ? "font-bold text-primary" : "font-medium",
              )}
            >
              <span className="relative flex size-7 items-center justify-center">
                <NavigationPendingHint label={tab.label} />
                <tab.icon className="size-6" strokeWidth={active ? 2.3 : 1.8} />
                {unreadLabel ? (
                  <span className="num absolute -right-2.5 -top-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-kapok px-1 text-[12px] font-bold leading-none text-white shadow-[0_0_0_2px_hsl(var(--card))]">
                    {unreadLabel}
                  </span>
                ) : null}
              </span>
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
