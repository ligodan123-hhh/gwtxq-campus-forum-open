"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Clock3, MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { CollaborationSummaryViewModel } from "@/lib/workflow-view-model";
import { cn } from "@/lib/utils";

type Props = {
  summary: CollaborationSummaryViewModel;
  busy?: boolean;
  onPrimaryAction?: () => void;
  className?: string;
};

const phaseTone = {
  waiting: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  collaborating: "bg-primary/10 text-primary",
  finished: "bg-secondary text-muted-foreground",
} as const;

function dueLabel(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

export function CollaborationContextCard({
  summary,
  busy = false,
  onPrimaryAction,
  className,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const hasDetails = Boolean(summary.place || summary.dueAt || summary.nextStep);

  return (
    <section
      data-collaboration-card="true"
      data-collaboration-phase={summary.visiblePhase}
      className={cn(
        "border-b border-border/60 bg-card px-3 py-2.5 shadow-[0_8px_24px_-22px_rgba(15,23,42,.55)]",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-primary/10 text-xs font-black text-primary">
          {summary.typeLabel.slice(0, 1)}
        </span>
        <button
          type="button"
          className="tap-feedback min-w-0 flex-1 rounded-[10px] text-left"
          aria-expanded={expanded}
          disabled={!hasDetails}
          onClick={() => hasDetails && setExpanded((value) => !value)}
        >
          <span className="flex min-w-0 items-center gap-2">
            <strong className="truncate text-sm leading-5">{summary.title}</strong>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                phaseTone[summary.visiblePhase],
              )}
            >
              {summary.statusLabel}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {summary.nextStep}
          </span>
        </button>
        {hasDetails ? (
          <button
            type="button"
            aria-label={expanded ? "收起协作事项" : "展开协作事项"}
            className="tap-feedback flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground"
            onClick={() => setExpanded((value) => !value)}
          >
            <ChevronDown
              className={cn("size-4 transition-transform", expanded && "rotate-180")}
            />
          </button>
        ) : null}
      </div>

      {expanded ? (
        <div className="mt-2.5 grid gap-2 border-t border-border/55 pt-2.5">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {summary.place ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5 text-primary" />
                {summary.place}
              </span>
            ) : null}
            {summary.dueAt ? (
              <span className="inline-flex items-center gap-1.5">
                <Clock3 className="size-3.5 text-primary" />
                {dueLabel(summary.dueAt)}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" className="min-h-10 rounded-[11px]">
              <Link href={summary.detailHref}>查看记录</Link>
            </Button>
            {summary.primaryAction && onPrimaryAction ? (
              <Button
                type="button"
                className="min-h-10 rounded-[11px]"
                disabled={busy}
                onClick={onPrimaryAction}
              >
                {summary.primaryAction.label}
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                className="min-h-10 rounded-[11px]"
                onClick={() => setExpanded(false)}
              >
                继续聊天
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
