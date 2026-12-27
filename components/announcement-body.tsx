import { cn } from "@/lib/utils";

export function AnnouncementBody({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <p className={cn("whitespace-pre-wrap break-words", className)}>
      {children}
    </p>
  );
}
