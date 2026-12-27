"use client";

import Link from "next/link";
import { ChevronRight, FileText, ShoppingBag, BriefcaseBusiness, UsersRound, Wrench, PackageSearch, MessageCircle, Sparkles } from "lucide-react";

import type { MessageContentCardViewModel } from "@/lib/message-center";
import { cn } from "@/lib/utils";

const contentTypeMeta: Record<MessageContentCardViewModel["contentType"], { label: string; icon: typeof FileText }> = {
  post: { label: "校园动态", icon: FileText },
  topic: { label: "话题", icon: Sparkles },
  market: { label: "闲置商品", icon: ShoppingBag },
  errand: { label: "跑腿任务", icon: BriefcaseBusiness },
  buddy: { label: "搭子招募", icon: UsersRound },
  skills: { label: "技能服务", icon: Wrench },
  lost: { label: "失物信息", icon: PackageSearch },
  treehole: { label: "树洞", icon: MessageCircle },
};

const coverToneClass: Record<MessageContentCardViewModel["coverTone"], string> = {
  teal: "bg-primary/10 text-primary",
  blue: "bg-primary/10 text-primary",
  gold: "bg-primary/10 text-primary",
  coral: "bg-primary/10 text-primary",
  mint: "bg-primary/10 text-primary",
};

export function ContentCardMessage({
  card,
  mine,
  timeLabel,
}: {
  card: MessageContentCardViewModel;
  mine: boolean;
  timeLabel: string;
}) {
  const meta = contentTypeMeta[card.contentType];
  const Icon = meta.icon;
  return (
    <div className={cn("mx-auto max-w-[88%]", mine ? "self-end" : "self-start")}>
      <Link
        href={card.href}
        className={cn(
          "tap-feedback block overflow-hidden rounded-[14px] border bg-card text-left shadow-sm transition active:scale-[0.99]",
          mine ? "border-primary/30" : "border-border/50",
        )}
      >
        <div className="flex items-start gap-2.5 p-2.5">
          <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-[10px]", coverToneClass[card.coverTone])}>
            <Icon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <span className="text-[10px] font-semibold text-primary">{meta.label}</span>
            <h4 className="mt-0.5 line-clamp-1 text-[13px] font-semibold text-foreground">{card.title}</h4>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-[1.5] text-muted-foreground">{card.summary}</p>
          </div>
          <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground/60" />
        </div>
        <div className="border-t border-border/40 bg-secondary/30 px-2.5 py-1.5 text-[10px] text-muted-foreground">
          来自 @{card.authorName} · <time>{timeLabel}</time>
        </div>
      </Link>
    </div>
  );
}
