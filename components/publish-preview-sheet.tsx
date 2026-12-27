"use client";

import type { ReactNode } from "react";
import { CalendarClock, Eye, MapPin } from "lucide-react";

import { MockSheet } from "@/components/mock-sheet";
import type { ContentDisclosure } from "@/lib/publishing";

const disclosureLabels: Record<ContentDisclosure, string> = {
  original: "原创",
  repost: "转载",
  ai_assisted: "AI 辅助",
  ai_generated: "AI 生成",
};

export function PublishPreviewSheet({
  open,
  onClose,
  authorName,
  title,
  body,
  media,
  disclosure,
  sourceNote,
  locationLabel,
  visibilityLabel,
  scheduledLabel,
}: {
  open: boolean;
  onClose: () => void;
  authorName: string;
  title: string;
  body: string;
  media?: ReactNode;
  disclosure: ContentDisclosure;
  sourceNote?: string;
  locationLabel?: string;
  visibilityLabel: string;
  scheduledLabel?: string;
}) {
  return (
    <MockSheet
      open={open}
      onClose={onClose}
      title="发布预览"
      description="预览内容层级；实际展示会根据页面宽度自动适配。"
      surface="solid"
    >
      <article className="overflow-hidden rounded-[20px] border border-border bg-card">
        <header className="flex items-center gap-3 p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-black text-primary">
            {authorName.slice(0, 1) || "我"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{authorName || "我的账号"}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">发布后 · {visibilityLabel}</p>
          </div>
          <Eye className="size-4 text-muted-foreground" />
        </header>
        <div className="grid gap-3 px-4 pb-4">
          {title.trim() ? <h2 className="text-base font-black leading-6">{title}</h2> : null}
          <p className="whitespace-pre-wrap text-sm leading-6 text-foreground/90">
            {body.trim() || "还没有填写正文。"}
          </p>
          {media}
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-muted-foreground">
            <span className="rounded-full bg-secondary px-2.5 py-1">{disclosureLabels[disclosure]}</span>
            {locationLabel ? <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1"><MapPin className="size-3" />{locationLabel}</span> : null}
            {scheduledLabel ? <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1"><CalendarClock className="size-3" />{scheduledLabel}</span> : null}
          </div>
          {disclosure === "repost" && sourceNote ? <p className="rounded-xl bg-secondary/55 p-3 text-xs leading-5 text-muted-foreground">来源：{sourceNote}</p> : null}
        </div>
      </article>
    </MockSheet>
  );
}
