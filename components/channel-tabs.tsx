"use client";

import { useRef } from "react";

import { cn } from "@/lib/utils";

type ChannelTabsProps = {
  items: string[];
  active?: string | null;
  className?: string;
  variant?: "segmented" | "underline";
  onChange?: (item: string) => void;
};

export function ChannelTabs({
  items,
  active,
  className,
  variant = "segmented",
  onChange,
}: ChannelTabsProps) {
  const currentActive = active === undefined ? items[0] : active;
  const fixedSegmented = variant === "segmented" && items.length <= 5;
  const underline = variant === "underline";
  const gridClass = items.length <= 2 ? "grid-cols-2" : items.length === 3 ? "grid-cols-3" : items.length === 4 ? "grid-cols-4" : "grid-cols-5";
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function moveFocus(index: number) {
    const nextIndex = (index + items.length) % items.length;
    tabRefs.current[nextIndex]?.focus();
    onChange?.(items[nextIndex]);
  }

  return (
    <div className={cn("relative w-full max-w-full overflow-hidden", className)}>
      <div
        className={cn(
          "w-full py-0.5",
          underline
            ? "px-0"
            : fixedSegmented
              ? "px-3"
              : "no-scrollbar overflow-x-auto px-4",
        )}
      >
        <div
          role="tablist"
          aria-label="内容频道"
          className={cn(
            underline
              ? "flex w-full border-b border-border/50"
              : "mx-auto rounded-[16px] border border-border/55 bg-card/88 p-1 shadow-[0_10px_28px_-24px_rgba(38,55,72,0.36)]",
            !underline && fixedSegmented
              ? cn("grid w-full max-w-[390px] gap-1", gridClass)
              : !underline
                ? "flex w-max max-w-full gap-1"
                : undefined,
          )}
        >
          {items.map((item) => {
            const selected = item === currentActive;

            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-pressed={selected}
                tabIndex={selected ? 0 : -1}
                ref={(element) => {
                  tabRefs.current[items.indexOf(item)] = element;
                }}
                className={cn(
                  "tap-feedback min-h-11 border-transparent text-center text-[13px] font-semibold leading-none transition sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45",
                  underline
                    ? "relative flex-1 rounded-none border-0 px-2"
                    : cn(
                        "rounded-[12px] border",
                        fixedSegmented ? "min-w-0 px-1.5" : "min-w-16 shrink-0 px-4",
                      ),
                  underline
                    ? selected
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground/80"
                    : selected
                      ? "bg-primary text-primary-foreground shadow-[0_8px_18px_rgba(16,185,129,.2)]"
                      : "bg-transparent text-foreground/62 hover:bg-secondary/60 hover:text-foreground",
                )}
                onClick={() => onChange?.(item)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowRight") {
                    event.preventDefault();
                    moveFocus(items.indexOf(item) + 1);
                  } else if (event.key === "ArrowLeft") {
                    event.preventDefault();
                    moveFocus(items.indexOf(item) - 1);
                  } else if (event.key === "Home") {
                    event.preventDefault();
                    moveFocus(0);
                  } else if (event.key === "End") {
                    event.preventDefault();
                    moveFocus(items.length - 1);
                  }
                }}
              >
                {item}
                {underline && selected ? (
                  <span className="absolute inset-x-0 bottom-0 mx-auto h-[2.5px] w-7 rounded-full bg-primary" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
