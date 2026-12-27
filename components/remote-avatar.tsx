import Image from "next/image";

import { cn } from "@/lib/utils";
import { mediaImageSrc } from "@/lib/media-variants";

export function RemoteAvatar({
  url,
  initials,
  name,
  className,
}: {
  url?: string | null;
  initials: string;
  name: string;
  className?: string;
}) {
  if (url) {
    return (
      <Image
        src={mediaImageSrc(url, "avatar_192") ?? url}
        width={192}
        height={192}
        alt={`${name}的头像`}
        loading="lazy"
        decoding="async"
        data-media-variant="avatar_192"
        className={cn("size-10 rounded-full object-cover", className)}
      />
    );
  }

  return (
    <span
      aria-label={`${name}的头像`}
      className={cn(
        "flex size-10 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary",
        className,
      )}
    >
      {initials}
    </span>
  );
}
