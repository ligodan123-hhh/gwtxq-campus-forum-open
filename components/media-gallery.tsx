"use client";

import { useCallback, useState } from "react";

import { MediaImage } from "@/components/media-image";
import { MediaLightbox } from "@/components/media-lightbox";
import { cn } from "@/lib/utils";

export function MediaGallery({ assetIds, className }: { assetIds: string[]; className?: string }) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const close = useCallback(() => setActiveId(null), []);
  const showAt = useCallback(
    (index: number) =>
      setActiveId(assetIds[(index + assetIds.length) % assetIds.length] ?? null),
    [assetIds],
  );
  if (assetIds.length === 0) return null;
  const visible = assetIds.slice(0, 9);
  const activeIndex = activeId ? assetIds.indexOf(activeId) : -1;

  return (
    <>
      <div className={cn("grid overflow-hidden rounded-[16px] bg-secondary/40", assetIds.length === 1 ? "grid-cols-1" : assetIds.length <= 4 ? "grid-cols-2 gap-0.5" : "grid-cols-3 gap-0.5", className)}>
        {visible.map((id, index) => (
          <button key={id} type="button" aria-label={`查看图片 ${index + 1}`} className={cn("tap-feedback relative overflow-hidden", assetIds.length === 1 ? "aspect-[4/3]" : "aspect-square")} onClick={(event) => { event.preventDefault(); event.stopPropagation(); setActiveId(id); }}>
            <MediaImage assetId={id} alt={`帖子图片 ${index + 1}`} className="size-full" />
          </button>
        ))}
      </div>
      <MediaLightbox
        activeIndex={activeId ? activeIndex : null}
        itemCount={assetIds.length}
        onClose={close}
        onShow={showAt}
      >
        {activeId ? (
          <MediaImage assetId={activeId} alt="放大查看的图片" className="max-h-full max-w-full rounded-[12px] object-contain" />
        ) : null}
      </MediaLightbox>
    </>
  );
}
