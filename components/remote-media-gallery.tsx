"use client";

import { useCallback, useState } from "react";

import { MediaLightbox } from "@/components/media-lightbox";
import { cn } from "@/lib/utils";
import {
  mediaImageSrc,
  type PublicMediaVariant,
} from "@/lib/media-variants";

export type RemoteMedia = {
  id: string;
  publicUrl: string | null;
  width?: number | null;
  height?: number | null;
};

export function RemoteMediaGallery({
  media,
  className,
  displayVariant = "feed",
  priority = false,
}: {
  media: RemoteMedia[];
  className?: string;
  displayVariant?: "thumb" | "feed" | "detail";
  priority?: boolean;
}) {
  const items = media
    .filter((item): item is RemoteMedia & { publicUrl: string } =>
      Boolean(item.publicUrl),
    )
    .slice(0, 9);
  const [active, setActive] = useState<number | null>(null);
  const close = useCallback(() => setActive(null), []);
  const show = useCallback(
    (index: number) => setActive((index + items.length) % items.length),
    [items.length],
  );
  if (!items.length) return null;
  const gridVariant = (index: number): PublicMediaVariant =>
    items.length > 1 ? "thumb" : index === 0 ? displayVariant : "thumb";
  const responsiveSources = (item: (typeof items)[number], variant: PublicMediaVariant) => {
    if (variant === "thumb") return undefined;
    if (variant === "detail") {
      return `${mediaImageSrc(item.publicUrl, "feed")} 960w, ${mediaImageSrc(item.publicUrl, "detail")} 1600w`;
    }
    return `${mediaImageSrc(item.publicUrl, "thumb")} 480w, ${mediaImageSrc(item.publicUrl, "feed")} 960w`;
  };
  return (
    <>
      <div
        className={cn(
          "grid overflow-hidden rounded-[16px] bg-secondary/40",
          items.length === 1
            ? "grid-cols-1"
            : items.length === 3
              ? "aspect-[4/3] grid-cols-2 grid-rows-2 gap-0.5"
              : items.length <= 4
                ? "grid-cols-2 gap-0.5"
                : "grid-cols-3 gap-0.5",
          className,
        )}
      >
        {items.map((item, index) => {
          const variant = gridVariant(index);
          return (
          <button
            key={item.id}
            type="button"
            aria-label={`查看图片 ${index + 1}`}
            className={cn(
              "tap-feedback overflow-hidden",
              items.length === 1
                ? "aspect-[4/3]"
                : items.length === 3
                  ? cn("h-full min-h-0", index === 0 && "row-span-2")
                  : "aspect-square",
            )}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setActive(index);
            }}
          >
            <img
              src={mediaImageSrc(item.publicUrl, variant) ?? item.publicUrl}
              srcSet={responsiveSources(item, variant)}
              sizes={
                variant === "thumb"
                  ? undefined
                  : "(max-width: 640px) calc(100vw - 24px), 520px"
              }
              width={item.width ?? 960}
              height={item.height ?? 720}
              alt={`内容图片 ${index + 1}`}
              loading={priority && index === 0 ? "eager" : "lazy"}
              fetchPriority={priority && index === 0 ? "high" : "auto"}
              decoding="async"
              data-media-variant={variant}
              className="size-full object-cover"
            />
          </button>
          );
        })}
      </div>
      <MediaLightbox
        activeIndex={active}
        itemCount={items.length}
        onClose={close}
        onShow={show}
      >
        {active !== null ? (
          <img
            src={
              mediaImageSrc(items[active]?.publicUrl, "detail") ??
              items[active]?.publicUrl
            }
            width={items[active]?.width ?? 1600}
            height={items[active]?.height ?? 1200}
            alt={`放大查看第 ${active + 1} 张图片`}
            decoding="async"
            data-media-variant="detail"
            className="max-h-full max-w-full rounded-[12px] object-contain"
          />
        ) : null}
      </MediaLightbox>
    </>
  );
}
