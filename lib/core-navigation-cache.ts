"use client";

import type { QueryClient } from "@tanstack/react-query";

import { apiRequest } from "@/lib/api-client";

const CORE_DATA_STALE_TIME_MS = 60_000;

function routePath(href: string) {
  return href.split("?")[0] || "/";
}

/** Warm the exact query keys consumed by the primary app tabs. */
export async function prefetchCoreRouteData(
  queryClient: QueryClient,
  href: string,
) {
  const route = routePath(href);
  if (route === "/") {
    // Home's RSC owns its first Feed page. BottomTabBar still prefetches the
    // route on intent; fetching the same Feed here would duplicate that read.
    return false;
  }
  if (route === "/circles") {
    await Promise.all([
      queryClient.prefetchQuery({
        queryKey: ["circles"],
        queryFn: () => apiRequest("/api/circles"),
        staleTime: CORE_DATA_STALE_TIME_MS,
      }),
      queryClient.prefetchQuery({
        queryKey: ["circles", "feature-stats"],
        queryFn: () => apiRequest("/api/circles/hub"),
        staleTime: CORE_DATA_STALE_TIME_MS,
      }),
    ]);
    return true;
  }
  if (route === "/messages") {
    await queryClient.prefetchQuery({
      queryKey: ["conversations"],
      queryFn: () => apiRequest("/api/conversations"),
      staleTime: CORE_DATA_STALE_TIME_MS,
    });
    return true;
  }
  if (route === "/me") {
    await Promise.all([
      queryClient.prefetchQuery({
        queryKey: ["me", "me"],
        queryFn: () => apiRequest("/api/me/profile"),
        staleTime: CORE_DATA_STALE_TIME_MS,
      }),
      queryClient.prefetchQuery({
        queryKey: ["profile", "me", "posts"],
        queryFn: () => apiRequest("/api/me/posts"),
        staleTime: CORE_DATA_STALE_TIME_MS,
      }),
      queryClient.prefetchQuery({
        queryKey: ["me", "management"],
        queryFn: () => apiRequest("/api/me/management"),
        staleTime: CORE_DATA_STALE_TIME_MS,
      }),
    ]);
    return true;
  }
  return false;
}
