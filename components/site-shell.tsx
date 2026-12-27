"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { LockKeyhole } from "lucide-react";

import { AuthGuard } from "@/components/auth-guard";
import { AnnouncementLayer } from "@/components/announcement-layer";
import { ImportantEventLayer } from "@/components/important-event-layer";
import { GrowthToastLayer } from "@/components/growth-toast-layer";
import { ToastLayer } from "@/components/ui/toast-layer";
import { BottomTabBar } from "@/components/bottom-tab-bar";
import { TopHeader } from "@/components/top-header";
import { usePlatformRuntime } from "@/components/platform-runtime-provider";
import { useActivityTracker } from "@/hooks/use-activity-tracker";
import {
  isAdminPortalPath,
  isPublicCommunityPath,
} from "@/lib/route-access";

export function SiteShell({
  children,
  serverAuthenticated = false,
}: {
  children: ReactNode;
  serverAuthenticated?: boolean;
}) {
  const pathname = usePathname();
  const platformRuntime = usePlatformRuntime();
  const isAdminPortal = isAdminPortalPath(pathname);
  const appLikeRoutes = ["/circles", "/messages", "/post/new", "/me", "/settings", "/profile", "/creator-center", "/manage", "/admin", "/network", "/activities"];
  const hideTopHeader = appLikeRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
  const isPostDetail = pathname.startsWith("/posts/");
  const hideBottomTabBar = pathname.startsWith("/creator-center/content/") || pathname.startsWith("/manage") || pathname.startsWith("/admin");
  const isPublicSystemPage = isPublicCommunityPath(pathname);
  const showReadOnlyNotice =
    platformRuntime.readOnly && !pathname.startsWith("/admin");
  useActivityTracker(!isPublicSystemPage && !isAdminPortal);

  if (isAdminPortal) {
    return <>{children}</>;
  }

  // Auth and platform status pages don't need the app shell or auth guard.
  if (isPublicSystemPage) {
    return <>{children}</>;
  }

  return (
    <AuthGuard serverAuthenticated={serverAuthenticated}>
      <div className="min-h-screen bg-background transition-colors duration-200">
        <AnnouncementLayer />
        <ImportantEventLayer />
        <GrowthToastLayer />
        <ToastLayer />
        {hideTopHeader ? null : isPostDetail ? <div className="hidden lg:block"><TopHeader /></div> : <TopHeader />}
        <main className={hideTopHeader ? "sunrise-band min-h-screen" : "sunrise-band min-h-[calc(100vh-48px)]"}>
          {showReadOnlyNotice ? (
            <div
              data-testid="platform-read-only-banner"
              className="border-b border-violet-200 bg-violet-50 text-violet-950 dark:border-violet-900 dark:bg-violet-950/35 dark:text-violet-100"
            >
              <div className="mx-auto flex min-h-12 w-full max-w-[880px] items-center gap-2 px-4 py-2 text-xs leading-5 sm:px-5">
                <LockKeyhole className="size-4 shrink-0" />
                <p>
                  <strong className="font-semibold">当前为只读模式。</strong>{" "}
                  {platformRuntime.writeDisabledReason}
                </p>
              </div>
            </div>
          ) : null}
          <div className="page-shell">{children}</div>
        </main>
        {hideBottomTabBar ? null : <BottomTabBar />}
      </div>
    </AuthGuard>
  );
}
