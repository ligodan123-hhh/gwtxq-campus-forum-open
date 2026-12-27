"use client";

import Image from "next/image";
import { useState } from "react";

import { MediaImage } from "@/components/media-image";
import { circleInitials } from "@/lib/circle-identity";
import { mediaImageSrc } from "@/lib/media-variants";
import { cn } from "@/lib/utils";

export function CircleAvatar({
  name,
  avatarUrl,
  avatarMediaId,
  className,
  imageClassName,
}: {
  name: string;
  avatarUrl?: string | null;
  avatarMediaId?: string | null;
  className?: string;
  imageClassName?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const visibleAvatarUrl = avatarUrl && avatarUrl !== failedUrl ? avatarUrl : null;
  return (
    <span
      aria-label={`${name}的圈子头像`}
      className={cn(
        "relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[14px] border border-border/45 bg-primary/10 text-xs font-black text-primary",
        className,
      )}
    >
      {visibleAvatarUrl ? (
        <Image
          src={mediaImageSrc(visibleAvatarUrl, "avatar_192") ?? visibleAvatarUrl}
          alt=""
          fill
          sizes="96px"
          loading="lazy"
          className={cn("object-cover", imageClassName)}
          onError={() => setFailedUrl(visibleAvatarUrl)}
        />
      ) : avatarMediaId ? (
        <MediaImage
          assetId={avatarMediaId}
          alt=""
          className={cn("absolute inset-0 size-full object-cover", imageClassName)}
        />
      ) : (
        <span aria-hidden="true">{circleInitials(name)}</span>
      )}
    </span>
  );
}
