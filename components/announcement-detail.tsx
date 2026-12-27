"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Megaphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { AnnouncementViewModel } from "@/lib/announcements";
import { announcementKindLabels, announcementStatusLabels } from "@/lib/announcements";
import { apiRequest } from "@/lib/api-client";
import { formatRelativeTime } from "@/lib/utils";
import { AnnouncementBody } from "@/components/announcement-body";

export function AnnouncementDetail({ item }: { item: AnnouncementViewModel }) {
  useEffect(() => {
    if (item.receipt?.version === item.version && item.receipt.readAt) return;
    void apiRequest("/api/announcements", {
      method: "POST",
      body: JSON.stringify({ id: item.id, action: "read" }),
    }).catch(() => undefined);
  }, [item.id, item.receipt?.readAt, item.receipt?.version, item.version]);

  const withdrawn = item.status === "withdrawn";
  return (
    <main className="mx-auto min-h-screen w-full max-w-[680px] px-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-4 sm:px-5 sm:pt-8">
      <Button asChild variant="ghost" className="-ml-2 min-h-11 rounded-full px-3">
        <Link href="/messages?mode=notifications">
          <ArrowLeft className="size-4" />
          返回通知
        </Link>
      </Button>
      <article className="mt-4 overflow-hidden rounded-[26px] border border-border/60 bg-card shadow-[var(--card-shadow)]">
        <header className="border-b border-border/60 bg-primary/[0.045] p-5 sm:p-7">
          <span className="grid size-11 place-items-center rounded-[15px] bg-primary/12 text-primary">
            <Megaphone className="size-5" />
          </span>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
            <span>{announcementKindLabels[item.kind]}</span>
            <span aria-hidden="true">·</span>
            <span>版本 {item.version}</span>
            <span aria-hidden="true">·</span>
            <span>{announcementStatusLabels[item.status]}</span>
          </div>
          <h1 className="mt-2 text-[26px] font-black leading-tight text-foreground sm:text-[32px]">
            {item.title}
          </h1>
          <p className="mt-2 text-xs text-muted-foreground">
            {formatRelativeTime(item.publishedAt ?? item.updatedAt)}
          </p>
        </header>
        <div className="p-5 sm:p-7">
          {withdrawn ? (
            <p className="mb-4 rounded-[14px] border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-100">
              该公告已撤回
            </p>
          ) : null}
          <AnnouncementBody className="text-[15px] leading-8 text-foreground">{item.body}</AnnouncementBody>
        </div>
      </article>
    </main>
  );
}
