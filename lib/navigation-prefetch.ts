const PREFETCH_REQUEST_STORAGE_KEY = "gwtxq-prefetch-requested-routes-v2";
const PREFETCH_STORAGE_KEY = "gwtxq-prefetched-routes-v2";
const VISITED_STORAGE_KEY = "gwtxq-visited-routes-v1";
const SCROLL_STORAGE_KEY = "gwtxq-core-scroll-v1";

function routePath(value: string) {
  try {
    return new URL(value, window.location.origin).pathname;
  } catch {
    return value.split("?")[0] || "/";
  }
}

function readSet(key: string) {
  try {
    return new Set<string>(JSON.parse(window.sessionStorage.getItem(key) ?? "[]"));
  } catch {
    return new Set<string>();
  }
}

function writeSet(key: string, values: Set<string>) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify([...values].slice(-20)));
  } catch {
    // Performance classification is best-effort only.
  }
}

export function markRoutePrefetched(href: string) {
  if (typeof window === "undefined") return;
  const values = readSet(PREFETCH_STORAGE_KEY);
  values.add(routePath(href));
  writeSet(PREFETCH_STORAGE_KEY, values);
}

export function markRoutePrefetchRequested(href: string) {
  if (typeof window === "undefined") return;
  const values = readSet(PREFETCH_REQUEST_STORAGE_KEY);
  values.add(routePath(href));
  writeSet(PREFETCH_REQUEST_STORAGE_KEY, values);
}

export function markRouteVisited(pathname: string) {
  if (typeof window === "undefined") return;
  const values = readSet(VISITED_STORAGE_KEY);
  values.add(routePath(pathname));
  writeSet(VISITED_STORAGE_KEY, values);
}

export function classifyRouteNavigation(href: string) {
  if (typeof window === "undefined") return "COLD_ROUTE_NAVIGATION";
  const route = routePath(href);
  if (readSet(PREFETCH_STORAGE_KEY).has(route)) return "WARM_DATA_NAVIGATION";
  if (readSet(VISITED_STORAGE_KEY).has(route)) return "WARM_ROUTE_NAVIGATION";
  if (readSet(PREFETCH_REQUEST_STORAGE_KEY).has(route))
    return "PREFETCH_REQUESTED_NAVIGATION";
  return "COLD_ROUTE_NAVIGATION";
}

export function saveCoreRouteScroll(pathname: string) {
  if (typeof window === "undefined") return;
  const route = routePath(pathname);
  if (!["/", "/circles", "/messages", "/me"].includes(route)) return;
  try {
    const current = JSON.parse(
      window.sessionStorage.getItem(SCROLL_STORAGE_KEY) ?? "{}",
    ) as Record<string, number>;
    current[route] = Math.max(0, Math.round(window.scrollY));
    window.sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Scroll memory is a progressive enhancement.
  }
}

export function restoreCoreRouteScroll(pathname: string) {
  if (typeof window === "undefined") return () => undefined;
  const route = routePath(pathname);
  let top: number | undefined;
  try {
    const current = JSON.parse(
      window.sessionStorage.getItem(SCROLL_STORAGE_KEY) ?? "{}",
    ) as Record<string, number>;
    top = current[route];
  } catch {
    return () => undefined;
  }
  if (!Number.isFinite(top) || (top ?? 0) <= 0) return () => undefined;

  let cancelled = false;
  let attempt = 0;
  let timer = 0;
  const cancel = () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
  const restore = () => {
    if (cancelled) return;
    attempt += 1;
    window.scrollTo({ top, behavior: "auto" });
    const reached = Math.abs(window.scrollY - (top ?? 0)) < 4;
    if (!reached && attempt < 6)
      timer = window.setTimeout(restore, attempt * 80);
  };
  const userEvents = ["touchstart", "wheel", "pointerdown"] as const;
  userEvents.forEach((name) =>
    window.addEventListener(name, cancel, { once: true, passive: true }),
  );
  timer = window.setTimeout(restore, 0);
  return () => {
    cancel();
    userEvents.forEach((name) => window.removeEventListener(name, cancel));
  };
}

export function clearNavigationMemory() {
  if (typeof window === "undefined") return;
  try {
    [
      PREFETCH_REQUEST_STORAGE_KEY,
      PREFETCH_STORAGE_KEY,
      VISITED_STORAGE_KEY,
      SCROLL_STORAGE_KEY,
      "gdufs-feed-return-position-v2",
    ].forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // Best-effort cleanup during logout.
  }
}

export function canPrefetchOnCurrentNetwork() {
  if (typeof navigator === "undefined" || document.visibilityState !== "visible") return false;
  const connection = (navigator as Navigator & {
    connection?: { effectiveType?: string; saveData?: boolean };
  }).connection;
  if (connection?.saveData) return false;
  return !["slow-2g", "2g"].includes(connection?.effectiveType?.toLowerCase() ?? "");
}
