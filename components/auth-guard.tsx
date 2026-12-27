"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";

export function AuthGuard({
  children,
  serverAuthenticated = false,
}: {
  children: React.ReactNode;
  serverAuthenticated?: boolean;
}) {
  const router = useRouter();
  const databaseBackend = useDatabaseBackend();
  const bootstrap = useAppBootstrap();
  const [ready, setReady] = useState(serverAuthenticated);

  useEffect(() => {
    if (databaseBackend) {
      if (bootstrap.isLoading) {
        if (serverAuthenticated) setReady(true);
        return;
      }
      if (bootstrap.data?.authenticated) setReady(true);
      else router.replace("/login");
    } else {
      // Mock/local mode (no database configured): only reached in local QA / dev.
      // Lazy-load the mock auth helpers so the heavy mock seed data is never part
      // of the production client bundle.
      void import("@/lib/mock-data")
        .then(({ isLoggedIn, initializeDefaultUsers }) => {
          initializeDefaultUsers();
          if (!isLoggedIn()) router.replace("/login");
          else setReady(true);
        })
        .catch(() => {
          router.replace("/login");
        });
    }
  }, [bootstrap.data?.authenticated, bootstrap.isLoading, databaseBackend, router, serverAuthenticated]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="mt-4 text-sm text-muted-foreground">加载中...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
