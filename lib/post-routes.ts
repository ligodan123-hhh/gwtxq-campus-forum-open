import type { HomeFeedItem } from "@/lib/mock-data";

const LOCAL_POST_PREFIX = "local-";
export const FEED_RETURN_STORAGE_KEY = "gdufs-feed-return-position-v2";

type PostRouteInput = Pick<HomeFeedItem, "detailId" | "detailHref">;

export type FeedReturnPosition = {
  href: string;
  scrollY: number;
  detailId: string;
  anchorOffset: number | null;
  itemIds: string[];
  savedAt: number;
};

export function getLocalPostDetailHref(postId: string) {
  return `/posts/local?postId=${encodeURIComponent(postId)}`;
}

export function getFeaturePostDetailHref(postId: string) {
  return `/posts/feature?postId=${encodeURIComponent(postId)}`;
}

export function getPostIdDetailHref(postId: string) {
  if (postId.startsWith(LOCAL_POST_PREFIX)) return getLocalPostDetailHref(postId);
  if (postId.startsWith("fg-")) return getFeaturePostDetailHref(postId);
  return `/posts/${encodeURIComponent(postId)}`;
}

export function getPostDetailHref(input: PostRouteInput) {
  if (input.detailId.startsWith(LOCAL_POST_PREFIX)) {
    return getLocalPostDetailHref(input.detailId);
  }

  if (input.detailId.startsWith("fg-")) {
    return getFeaturePostDetailHref(input.detailId);
  }

  const legacyLocalMatch = input.detailHref.match(/\/posts\/(local-[^/?#]+)/);
  if (legacyLocalMatch?.[1]) {
    return getLocalPostDetailHref(legacyLocalMatch[1]);
  }

  return input.detailHref || getPostIdDetailHref(input.detailId);
}

export function getPostCommentHref(input: PostRouteInput) {
  const detailHref = getPostDetailHref(input);
  const separator = detailHref.includes("?") ? "&" : "?";
  return `${detailHref}${separator}focus=comments#comments`;
}

export function rememberFeedReturnPosition(detailId: string) {
  if (typeof window === "undefined") return;

  const escapedId = globalThis.CSS?.escape
    ? globalThis.CSS.escape(detailId)
    : detailId.replace(/["\\]/g, "\\$&");
  const anchor = document.querySelector<HTMLElement>(
    `[data-feed-item-id="${escapedId}"]`,
  );

  const payload: FeedReturnPosition = {
    href: `${window.location.pathname}${window.location.search}`,
    scrollY: window.scrollY,
    detailId,
    anchorOffset: anchor?.getBoundingClientRect().top ?? null,
    itemIds: Array.from(
      document.querySelectorAll<HTMLElement>("[data-feed-item-id]"),
    )
      .map((item) => item.dataset.feedItemId ?? "")
      .filter(Boolean),
    savedAt: Date.now(),
  };

  try {
    sessionStorage.setItem(FEED_RETURN_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Scroll restoration is a convenience; navigation must still work without storage.
  }
}

export function readFeedReturnPosition(): FeedReturnPosition | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = sessionStorage.getItem(FEED_RETURN_STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<FeedReturnPosition>;
    if (
      typeof value.href !== "string" ||
      typeof value.scrollY !== "number" ||
      typeof value.detailId !== "string"
    ) {
      return null;
    }
    return {
      href: value.href,
      scrollY: value.scrollY,
      detailId: value.detailId,
      anchorOffset:
        typeof value.anchorOffset === "number" ? value.anchorOffset : null,
      itemIds: Array.isArray(value.itemIds)
        ? value.itemIds.filter((item): item is string => typeof item === "string")
        : [],
      savedAt: typeof value.savedAt === "number" ? value.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function isPendingFeedReturn(href?: string) {
  if (typeof window === "undefined") return false;
  const stored = readFeedReturnPosition();
  if (!stored) return false;
  const currentHref = href ?? `${window.location.pathname}${window.location.search}`;
  return stored.href === currentHref && Date.now() - stored.savedAt < 30 * 60_000;
}

export function clearFeedReturnPosition() {
  if (typeof window === "undefined") return;

  try {
    sessionStorage.removeItem(FEED_RETURN_STORAGE_KEY);
  } catch {
    // Ignore browsers that disable session storage.
  }
}
