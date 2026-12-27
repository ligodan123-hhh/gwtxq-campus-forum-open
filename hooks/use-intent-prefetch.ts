"use client";

import { useCallback, useRef } from "react";
import { useRouter } from "next/navigation";

import {
  canPrefetchOnCurrentNetwork,
  markRoutePrefetchRequested,
} from "@/lib/navigation-prefetch";

/** Prefetch only the route a user is actively pointing at, focusing, or touching. */
export function useIntentPrefetch(href: string) {
  const router = useRouter();
  const requestedHrefRef = useRef("");

  return useCallback(() => {
    if (!href || requestedHrefRef.current === href) return;
    if (!canPrefetchOnCurrentNetwork()) return;
    requestedHrefRef.current = href;
    markRoutePrefetchRequested(href);
    router.prefetch(href);
  }, [href, router]);
}
