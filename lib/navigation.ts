type BackRouter = {
  back: () => void;
  push: (href: string) => void;
};

export function sanitizeInternalHref(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

export function safeNavigateBack(router: BackRouter, fallback = "/") {
  if (typeof window !== "undefined" && window.history.length > 1) {
    router.back();
    return;
  }

  router.push(fallback);
}
