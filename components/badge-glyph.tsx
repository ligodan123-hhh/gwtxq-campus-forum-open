import {
  getBadgeAssetPath,
  getBadgeAssetSet,
  type BadgeAssetScale,
} from "@/lib/badge-assets";
import { cn } from "@/lib/utils";

export function BadgeGlyph({
  badgeId,
  name,
  className,
  decorative = false,
  scale = "medium",
}: {
  badgeId: string;
  name: string;
  className?: string;
  decorative?: boolean;
  scale?: BadgeAssetScale;
}) {
  const src = getBadgeAssetPath(badgeId, scale);
  const asset = getBadgeAssetSet(badgeId);

  if (!src) {
    return (
      <span
        className={cn(
          "inline-flex items-center justify-center font-black text-primary",
          className,
        )}
        aria-hidden={decorative || undefined}
        aria-label={decorative ? undefined : `${name}徽章`}
      >
        {name.slice(0, 1)}
      </span>
    );
  }

  return (
    <img
      src={src}
      srcSet={
        scale === "small" || !asset
          ? undefined
          : `${asset.medium} 64w, ${asset.large} 128w, ${asset.detail} 256w`
      }
      sizes={
        scale === "small"
          ? undefined
          : scale === "detail"
            ? "256px"
            : scale === "large"
              ? "128px"
              : "64px"
      }
      alt={decorative ? "" : `${name}徽章`}
      aria-hidden={decorative || undefined}
      className={cn("block object-contain", className)}
    />
  );
}
