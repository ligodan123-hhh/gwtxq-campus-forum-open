export const PUBLIC_MEDIA_VARIANTS = [
  "avatar_96",
  "avatar_192",
  "thumb",
  "feed",
  "detail",
] as const;

export type PublicMediaVariant = (typeof PUBLIC_MEDIA_VARIANTS)[number];

export type PublicMediaVariantSpec = {
  name: PublicMediaVariant;
  maxEdge: number;
  quality: number;
};

const AVATAR_VARIANTS: PublicMediaVariantSpec[] = [
  { name: "avatar_96", maxEdge: 96, quality: 80 },
  { name: "avatar_192", maxEdge: 192, quality: 80 },
];

const CONTENT_VARIANTS: PublicMediaVariantSpec[] = [
  { name: "thumb", maxEdge: 480, quality: 80 },
  { name: "feed", maxEdge: 960, quality: 80 },
  { name: "detail", maxEdge: 1600, quality: 82 },
];

export function publicMediaVariantSpecs(purpose: string) {
  if (purpose === "verification") return [];
  if (purpose === "avatar" || purpose === "circle-avatar") {
    return AVATAR_VARIANTS;
  }
  return CONTENT_VARIANTS;
}

export function isPublicMediaVariant(
  value: string | null | undefined,
): value is PublicMediaVariant {
  return PUBLIC_MEDIA_VARIANTS.includes(value as PublicMediaVariant);
}

export function mediaVariantObjectKey(
  sourceObjectKey: string,
  variant: PublicMediaVariant,
) {
  return `${sourceObjectKey}.variants/${variant}.webp`;
}

export function mediaVariantUrl(
  publicUrl: string | null | undefined,
  variant: PublicMediaVariant,
) {
  if (!publicUrl) return null;
  if (!publicUrl.includes("/api/media/public/")) return publicUrl;
  const separator = publicUrl.includes("?") ? "&" : "?";
  return `${publicUrl}${separator}variant=${variant}`;
}

// next/image treats an absolute URL as remote even when it points back to this
// app. Keep public API URLs absolute elsewhere, but use a local path for image
// optimization so same-origin media does not require remotePatterns.
export function mediaImageSrc(
  publicUrl: string | null | undefined,
  variant: PublicMediaVariant,
) {
  const url = mediaVariantUrl(publicUrl, variant);
  if (!url || !/^https?:\/\//.test(url)) return url;
  try {
    const publicOrigin = new URL(process.env.NEXT_PUBLIC_APP_URL ?? "").origin;
    const image = new URL(url);
    if (image.origin === publicOrigin && image.pathname.startsWith("/api/media/public/")) {
      return `${image.pathname}${image.search}`;
    }
  } catch {
    // Preserve the original URL when the runtime origin is unavailable.
  }
  return url;
}

export function boundedVariantDimensions(
  width: number | null | undefined,
  height: number | null | undefined,
  maxEdge: number,
) {
  if (!width || !height || width <= 0 || height <= 0) return null;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
