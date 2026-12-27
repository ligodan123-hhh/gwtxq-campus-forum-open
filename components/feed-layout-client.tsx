"use client";

import { useState } from "react";
import { Columns2, Rows3 } from "lucide-react";

import { FeedCard, type FeedLayout } from "@/components/feed-card";
import type { HomeFeedItem } from "@/lib/mock-data";
import { cn } from "@/lib/utils";

export const LAYOUT_STORAGE_KEY = "gdufs-feed-layout";

const layoutOptions: {
  key: FeedLayout;
  label: string;
  icon: typeof Rows3;
}[] = [
  { key: "comfortable", label: "舒适", icon: Rows3 },
  { key: "compact", label: "双列", icon: Columns2 },
];

export function isFeedLayout(value: string | null): value is FeedLayout {
  return value === "comfortable" || value === "compact";
}

export function LayoutSwitcher({
  layout,
  onLayoutChange,
  className,
}: {
  layout: FeedLayout;
  onLayoutChange: (layout: FeedLayout) => void;
  className?: string;
}) {
  return (
    <div className={cn("no-scrollbar w-full overflow-x-auto", className)}>
      <div className="flex w-max min-w-full gap-2 pb-0.5">
        {layoutOptions.map((item) => {
          const Icon = item.icon;
          const selected = item.key === layout;

          return (
            <button
              key={item.key}
              type="button"
              className={cn(
                "tap-feedback inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium shadow-sm transition",
                selected
                  ? "border-primary bg-primary text-primary-foreground shadow-[var(--glow)]"
                  : "theme-panel text-muted-foreground hover:text-foreground",
              )}
              onClick={() => onLayoutChange(item.key)}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FeedLayoutClient({
  items,
  defaultLayout = "comfortable",
  enablePreferenceActions = false,
}: {
  items: HomeFeedItem[];
  defaultLayout?: FeedLayout;
  enablePreferenceActions?: boolean;
}) {
  const [layout] = useState<FeedLayout>(defaultLayout);

  return (
    <div className="grid gap-3">
      {layout === "compact" ? (
        <section
          className="w-full min-w-0 columns-2 gap-2.5 pb-2 sm:gap-3"
          data-testid="feed-masonry"
        >
          {items.map((item) => (
            <div key={item.id} className="mb-3 min-w-0 break-inside-avoid">
              <FeedCard item={item} layout={layout} enablePreferenceActions={enablePreferenceActions} />
            </div>
          ))}
        </section>
      ) : (
        <section
          className="grid w-full min-w-0 grid-cols-1 gap-3.5 pb-2 sm:gap-4"
        >
          {items.map((item) => (
            <FeedCard key={item.id} item={item} layout={layout} enablePreferenceActions={enablePreferenceActions} />
          ))}
        </section>
      )}
    </div>
  );
}
