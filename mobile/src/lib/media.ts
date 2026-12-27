import { getApiBaseUrl } from "@/api/client";

/**
 * Media URL resolution.
 *
 * The server returns either an absolute CDN URL or a storage path. Relative
 * paths are resolved against the API origin so images work regardless of which
 * environment the build points at.
 */
export function resolveMediaUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const base = getApiBaseUrl();
  return `${base}${value.startsWith("/") ? value : `/${value}`}`;
}

/** Picks the best display URL out of the several shapes media can arrive in. */
export function pickMediaUrl(
  media: { publicUrl?: string | null } | string | null | undefined,
): string | null {
  if (!media) return null;
  if (typeof media === "string") return resolveMediaUrl(media);
  return resolveMediaUrl(media.publicUrl);
}
