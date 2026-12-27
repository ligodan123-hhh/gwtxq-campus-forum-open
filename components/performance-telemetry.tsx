"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import {
  classifyRouteNavigation,
  markRouteVisited,
} from "@/lib/navigation-prefetch";
import { MEANINGFUL_UI_EVENT } from "@/hooks/use-meaningful-ui";

type MetricName =
  | "TTFB"
  | "FCP"
  | "LCP"
  | "INP"
  | "CLS"
  | "FID"
  | "ROUTE"
  | "API"
  | "RSC_TTFB"
  | "RSC_DOWNLOAD"
  | "CLIENT_RENDER"
  | "MEANINGFUL_UI"
  | "LONG_TASK";

type QueuedMetric = {
  id: string;
  name: MetricName;
  value: number;
  rating: "good" | "needs-improvement" | "poor" | "unknown";
  navigationType: string;
  route: string;
  fromRoute?: string;
  toRoute?: string;
  resource?: string;
};

type RouteTransition = {
  startedAt: number;
  fromRoute: string;
  toRoute: string;
  latestRscEnd: number | null;
  navigationType: string;
};

type NetworkInformationLike = {
  effectiveType?: string;
  saveData?: boolean;
};

function routeTemplate(pathname: string) {
  return pathname
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id")
    .replace(/\/posts\/[^/]+/g, "/posts/:id")
    .replace(/\/post\/[^/]+/g, "/post/:id")
    .replace(/\/profile\/[^/]+/g, "/profile/:id")
    .replace(/\/circles\/[^/]+/g, "/circles/:slug")
    .slice(0, 120);
}

function resourceTemplate(pathname: string) {
  return routeTemplate(pathname).replace(/\/api\/posts\/:id(?:\/.*)?$/, "/api/posts/:id");
}

function isCoreNavigationMetric(name: MetricName) {
  return [
    "ROUTE",
    "RSC_TTFB",
    "RSC_DOWNLOAD",
    "CLIENT_RENDER",
    "MEANINGFUL_UI",
  ].includes(name);
}

function deviceClass() {
  if (window.innerWidth <= 520) return "mobile" as const;
  if (window.innerWidth <= 1024) return "tablet" as const;
  return "desktop" as const;
}

function networkClass() {
  const connection = (navigator as Navigator & {
    connection?: NetworkInformationLike;
  }).connection;
  const value = connection?.effectiveType?.toLowerCase();
  if (value && ["slow-2g", "2g", "3g", "4g"].includes(value)) return value;
  return "unknown";
}

export function PerformanceTelemetry({
  enabled,
  sampleRate = 0.2,
}: {
  enabled: boolean;
  sampleRate?: number;
}) {
  const pathname = usePathname();
  const routeRef = useRef(routeTemplate(pathname));
  const sampledRef = useRef<boolean | null>(null);
  const queueRef = useRef<QueuedMetric[]>([]);
  const timerRef = useRef<number | null>(null);
  const transitionRef = useRef<RouteTransition | null>(null);
  const enqueueRef = useRef<(metric: QueuedMetric) => void>(() => undefined);

  routeRef.current = routeTemplate(pathname);
  if (sampledRef.current === null && typeof window !== "undefined") {
    const storageKey = "gdufs-performance-sample";
    const stored = window.sessionStorage.getItem(storageKey);
    sampledRef.current = stored
      ? stored === "1"
      : Math.random() < Math.min(1, Math.max(0, sampleRate));
    window.sessionStorage.setItem(storageKey, sampledRef.current ? "1" : "0");
  }

  function flush() {
    if (!enabled || !queueRef.current.length) return;
    const metrics = queueRef.current.splice(0, 20);
    const connection = (navigator as Navigator & {
      connection?: NetworkInformationLike;
    }).connection;
    const body = JSON.stringify({
      device: deviceClass(),
      network: networkClass(),
      saveData: Boolean(connection?.saveData),
      metrics,
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon(
        "/api/telemetry/performance",
        new Blob([body], { type: "application/json" }),
      );
    } else {
      void fetch("/api/telemetry/performance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => undefined);
    }
  }

  function enqueue(metric: QueuedMetric) {
    if (
      !enabled
      || (!sampledRef.current && !isCoreNavigationMetric(metric.name))
      || !Number.isFinite(metric.value)
    ) return;
    queueRef.current.push({ ...metric, value: Math.max(0, metric.value) });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(flush, 1_500);
  }
  enqueueRef.current = enqueue;

  const reportWebVital = useCallback<
    Parameters<typeof useReportWebVitals>[0]
  >((metric) => {
    if (!["TTFB", "FCP", "LCP", "INP", "CLS", "FID"].includes(metric.name)) {
      return;
    }
    enqueueRef.current({
      id: metric.id,
      name: metric.name as MetricName,
      value: metric.value,
      rating: metric.rating,
      navigationType: "COLD_PAGE_LOAD",
      route: routeRef.current,
    });
  }, []);
  useReportWebVitals(reportWebVital);

  useEffect(() => {
    if (!enabled) return;
    markRouteVisited(pathname);
    const transition = transitionRef.current;
    if (!transition) return;
    const routeCommittedAt = performance.now();
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        const completedAt = performance.now();
        const shared = {
          rating: "unknown" as const,
          navigationType: transition.navigationType,
          route: routeRef.current,
          fromRoute: transition.fromRoute,
          toRoute: routeRef.current,
        };
        enqueue({
          ...shared,
          id: crypto.randomUUID(),
          name: "ROUTE",
          value: completedAt - transition.startedAt,
        });
        enqueue({
          ...shared,
          id: crypto.randomUUID(),
          name: "CLIENT_RENDER",
          value: completedAt - routeCommittedAt,
        });
        const pendingTransition = transition;
        window.setTimeout(() => {
          if (transitionRef.current === pendingTransition)
            transitionRef.current = null;
        }, 15_000);
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [enabled, pathname]);

  useEffect(() => {
    if (!enabled) return;
    const markNavigation = (event: Event) => {
      let destination = new URL(window.location.href);
      if (event.type === "click") {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const anchor = target.closest("a[href]");
        if (!(anchor instanceof HTMLAnchorElement)) return;
        destination = new URL(anchor.href, window.location.href);
        if (
          destination.origin !== window.location.origin ||
          destination.pathname === window.location.pathname
        ) {
          return;
        }
      }
      transitionRef.current = {
        startedAt: performance.now(),
        fromRoute: routeRef.current,
        toRoute: routeTemplate(destination.pathname),
        latestRscEnd: null,
        navigationType: classifyRouteNavigation(destination.pathname),
      };
    };
    document.addEventListener("click", markNavigation, true);
    window.addEventListener("popstate", markNavigation);
    const onMeaningfulUi = (event: Event) => {
      const route = routeTemplate(
        (event as CustomEvent<{ route?: string }>).detail?.route ?? "",
      );
      const transition = transitionRef.current;
      if (!transition || route !== transition.toRoute) return;
      enqueue({
        id: crypto.randomUUID(),
        name: "MEANINGFUL_UI",
        value: performance.now() - transition.startedAt,
        rating: "unknown",
        navigationType: transition.navigationType,
        route,
        fromRoute: transition.fromRoute,
        toRoute: transition.toRoute,
      });
      transitionRef.current = null;
    };
    window.addEventListener(MEANINGFUL_UI_EVENT, onMeaningfulUi);

    const observer =
      typeof PerformanceObserver !== "undefined"
        ? new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.entryType !== "resource") continue;
              const resource = entry as PerformanceResourceTiming;
              const url = new URL(resource.name, window.location.href);
              if (url.origin !== window.location.origin) continue;
              const transition = transitionRef.current;
              if (
                transition
                && url.searchParams.has("_rsc")
                && resource.startTime >= transition.startedAt - 10
              ) {
                const shared = {
                  rating: "unknown" as const,
                  navigationType: transition.navigationType,
                  route: transition.toRoute,
                  fromRoute: transition.fromRoute,
                  toRoute: transition.toRoute,
                  resource: resourceTemplate(url.pathname),
                };
                enqueue({
                  ...shared,
                  id: crypto.randomUUID(),
                  name: "RSC_TTFB",
                  value: Math.max(0, resource.responseStart - resource.startTime),
                });
                enqueue({
                  ...shared,
                  id: crypto.randomUUID(),
                  name: "RSC_DOWNLOAD",
                  value: Math.max(0, resource.responseEnd - resource.responseStart),
                });
                transition.latestRscEnd = Math.max(
                  transition.latestRscEnd ?? 0,
                  resource.responseEnd,
                );
                continue;
              }
              if (
                !url.pathname.startsWith("/api/")
                || url.pathname === "/api/telemetry/performance"
              ) continue;
              enqueue({
                id: crypto.randomUUID(),
                name: "API",
                value: resource.duration,
                rating: "unknown",
                navigationType: resource.initiatorType,
                route: routeRef.current,
                resource: resourceTemplate(url.pathname),
              });
            }
          })
        : null;
    observer?.observe({ type: "resource", buffered: true });
    const longTaskObserver =
      typeof PerformanceObserver !== "undefined"
        ? new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              enqueue({
                id: crypto.randomUUID(),
                name: "LONG_TASK",
                value: entry.duration,
                rating: entry.duration > 200 ? "poor" : "needs-improvement",
                navigationType: "main-thread",
                route: routeRef.current,
              });
            }
          })
        : null;
    try {
      longTaskObserver?.observe({ type: "longtask", buffered: true });
    } catch {
      longTaskObserver?.disconnect();
    }
    const onPageHide = () => flush();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("click", markNavigation, true);
      window.removeEventListener("popstate", markNavigation);
      window.removeEventListener(MEANINGFUL_UI_EVENT, onMeaningfulUi);
      window.removeEventListener("pagehide", onPageHide);
      observer?.disconnect();
      longTaskObserver?.disconnect();
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      flush();
    };
  }, [enabled]);

  return null;
}
