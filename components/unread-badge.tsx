import { cn } from "@/lib/utils";

export function UnreadBadge({
  count,
  muted = false,
  className,
}: {
  count: number;
  muted?: boolean;
  className?: string;
}) {
  if (count <= 0) return null;
  const label = count >= 100 ? "99+" : String(count);

  return (
    <span
      className={cn(
        "num inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[13px] font-bold leading-none text-white",
        muted ? "bg-muted-foreground/60" : "bg-kapok",
        className,
      )}
    >
      {label}
    </span>
  );
}
