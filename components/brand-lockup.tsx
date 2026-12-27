import Image from "next/image";

import { cn } from "@/lib/utils";

export function BrandIcon({
  size = 40,
  className,
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/brand/gwtxq-icon-128.png"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      priority={priority}
      className={cn("shrink-0 object-contain", className)}
    />
  );
}

export function BrandLockup({
  compact = false,
  className,
  iconClassName,
  priority = false,
}: {
  compact?: boolean;
  className?: string;
  iconClassName?: string;
  priority?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-2.5 text-left",
        className,
      )}
      aria-label="校园同学圈"
    >
      <BrandIcon
        size={compact ? 36 : 44}
        priority={priority}
        className={iconClassName}
      />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[17px] font-semibold tracking-[-0.01em] text-foreground">
          校园同学圈
        </span>
        {compact ? null : (
          <span className="mt-0.5 block truncate text-[11px] font-medium tracking-[0.04em] text-muted-foreground">
            记录生活 · 认识同学 · 连接校园
          </span>
        )}
      </span>
    </span>
  );
}
