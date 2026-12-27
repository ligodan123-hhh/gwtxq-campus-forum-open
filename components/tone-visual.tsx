import { cn } from "@/lib/utils";
import type { Circle } from "@/lib/mock-data";

const toneClass: Record<Circle["accent"], string> = {
  teal: "bg-primary/12 text-foreground",
  blue: "bg-secondary/80 text-foreground",
  gold: "bg-accent/55 text-foreground",
  coral: "bg-destructive/10 text-foreground",
  mint: "bg-primary/10 text-foreground",
};

type ToneVisualProps = {
  tone: Circle["accent"];
  label: string;
  className?: string;
};

export function ToneVisual({ tone, label, className }: ToneVisualProps) {
  return (
    <div
      className={cn(
        "flex aspect-[4/3] min-h-32 items-end rounded-md p-4 text-sm font-semibold",
        toneClass[tone],
        className,
      )}
    >
      <span className="theme-panel rounded-md px-2 py-1 shadow-sm">{label}</span>
    </div>
  );
}
