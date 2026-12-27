import Image from "next/image";
import Link from "next/link";
import type { MouseEventHandler } from "react";

import { cn } from "@/lib/utils";
import { mediaImageSrc } from "@/lib/media-variants";

export function UserAvatarLink({
  href,
  initials,
  name,
  avatarUrl,
  className,
}: {
  href: string;
  initials: string;
  name: string;
  avatarUrl?: string | null;
  className?: string;
}) {
  const stopPropagation: MouseEventHandler<HTMLAnchorElement> = (event) => {
    event.stopPropagation();
  };

  return (
    <Link
      href={href}
      aria-label={`查看主页：${name}`}
      className={cn(
        "tap-feedback relative z-20 flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary font-semibold text-primary-foreground transition active:scale-95",
        className,
      )}
      onClick={stopPropagation}
    >
      {avatarUrl ? (
        <Image
          src={mediaImageSrc(avatarUrl, "avatar_192") ?? avatarUrl}
          alt={`${name}的头像`}
          fill
          sizes="96px"
          loading="lazy"
          className="object-cover"
        />
      ) : (
        initials
      )}
    </Link>
  );
}
