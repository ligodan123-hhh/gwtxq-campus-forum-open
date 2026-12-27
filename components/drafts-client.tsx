"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, FilePenLine, Plus, Trash2 } from "lucide-react";

import { MockDialog } from "@/components/mock-dialog";
import { MobileShell } from "@/components/mobile-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMockStore } from "@/hooks/use-mock-store";
import type { MockDraftRecord, MockDraftType } from "@/lib/mock-store";
import { cn } from "@/lib/utils";

const draftTypeLabels: Record<MockDraftType, string> = {
  daily: "校园日常",
  circle: "圈子内容",
  market: "二手闲置",
  errand: "校园跑腿",
  skills: "技能服务",
  buddy: "寻找搭子",
  lost: "失物招领",
  treehole: "匿名树洞",
};

function draftHref(draft: MockDraftRecord, fromHref: string) {
  const params = new URLSearchParams({
    type: draft.type,
    draft: draft.id,
    from: fromHref,
  });
  if (draft.circleSlug) params.set("circle", draft.circleSlug);
  return `/post/new?${params.toString()}`;
}

export function DraftList({
  fromHref = "/creator-center?tab=drafts",
}: {
  fromHref?: string;
}) {
  const { state, deleteDraft } = useMockStore();
  const [target, setTarget] = useState<MockDraftRecord | null>(null);
  const drafts = useMemo(
    () => [...state.drafts].sort((left, right) => right.savedAt.localeCompare(left.savedAt)),
    [state.drafts],
  );

  const typeTone: Record<string, string> = {
    daily: "bg-[var(--tint-coral)] text-[var(--tint-coral-text)] border-[var(--tint-coral-border)]",
    circle: "bg-[var(--tint-blue)] text-[var(--tint-blue-text)] border-[var(--tint-blue-border)]",
    market: "bg-[var(--tint-gold)] text-[#6b4d0a] border-[var(--tint-gold-border)]",
    errand: "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border-[var(--tint-teal-border)]",
    skills: "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border-[var(--tint-teal-border)]",
    buddy: "bg-[var(--tint-coral)] text-[var(--tint-coral-text)] border-[var(--tint-coral-border)]",
    lost: "bg-[var(--tint-blue)] text-[var(--tint-blue-text)] border-[var(--tint-blue-border)]",
    treehole: "bg-[var(--tint-ink)] text-[#3f5158] border-[var(--tint-ink-border)]",
  };

  return (
    <>
      {drafts.length > 0 ? (
        <section className="grid gap-3">
          {drafts.map((draft) => (
            <article key={draft.id} className="accent-card p-4">
              <div className="flex min-w-0 items-start gap-3">
                <span className="accent-icon bg-[var(--tint-gold)] text-[#6b4d0a] border border-[var(--tint-gold-border)]">
                  <FilePenLine className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={cn("rounded-[9px] px-2.5 py-1 text-[11px] font-black border", typeTone[draft.type])}>
                      {draftTypeLabels[draft.type]}
                    </Badge>
                    <span className="text-[11px] font-semibold text-muted-foreground">{draft.savedAt}</span>
                  </div>
                  <h2 className="mt-2 line-clamp-2 text-[15px] font-black leading-6">
                    {draft.title}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-[13px] leading-5 text-muted-foreground font-medium">
                    {draft.summary}
                  </p>
                </div>
              </div>
              <div className="mt-3.5 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-10 rounded-[14px] text-destructive border-destructive/20 bg-destructive/5"
                  onClick={() => setTarget(draft)}
                >
                  <Trash2 className="size-4" />
                  删除
                </Button>
                <Button asChild size="sm" className="h-10 rounded-[14px] shadow-glowA">
                  <Link href={draftHref(draft, fromHref)}>
                    <FilePenLine className="size-4" />
                    继续编辑
                  </Link>
                </Button>
              </div>
            </article>
          ))}
        </section>
      ) : (
        <section className="accent-card border-dashed border-2 px-5 py-10 text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-[22px] bg-secondary/60 text-muted-foreground">
            <FilePenLine className="size-8" />
          </span>
          <p className="mt-4 text-[16px] font-black">还没有草稿</p>
          <p className="mx-auto mt-1.5 max-w-[280px] text-[13px] leading-6 text-muted-foreground font-medium">
            在发布页点"保存草稿"，未写完的内容会保留在这里。
          </p>
          <Button asChild className="mt-5 h-12 rounded-[16px] shadow-glowA">
            <Link href={`/post/new?from=${encodeURIComponent(fromHref)}`}>
              <Plus className="size-4" />
              新建内容
            </Link>
          </Button>
        </section>
      )}

      <MockDialog
        open={Boolean(target)}
        title="删除草稿"
        description="删除后只会移除这份本地草稿，不影响已经发布的内容。"
        variant="confirm"
        onClose={() => setTarget(null)}
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setTarget(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                if (target) deleteDraft(target.id);
                setTarget(null);
              }}
            >
              确认删除
            </Button>
          </>
        }
      />
    </>
  );
}

export function DraftsClient() {
  return (
    <MobileShell>
      <div className="mx-auto grid w-full max-w-[520px] gap-4 px-4 pb-28 pt-4">
        <header className="frosted-nav sticky top-0 z-20 -mx-4 flex h-14 items-center justify-between px-4 shadow-navA">
          <Button asChild variant="ghost" size="icon" className="rounded-full border border-border/40 bg-background/70 shadow-sm" aria-label="返回内容管理">
            <Link href="/creator-center?tab=drafts">
              <ArrowLeft className="size-5" />
            </Link>
          </Button>
          <h1 className="text-[19px] font-black tracking-tight">草稿箱</h1>
          <span className="size-10" />
        </header>
        <section className="accent-card border-2 border-[var(--tint-gold-border)] bg-[var(--tint-gold)] p-4 text-[#6b4d0a]">
          <p className="text-[14px] font-extrabold">未完成的内容</p>
          <p className="mt-1 text-[12px] leading-5 text-[#8a6a1a]/90">
            草稿只保存在当前浏览器，继续编辑会回到对应的发布器。
          </p>
        </section>
        <DraftList />
      </div>
    </MobileShell>
  );
}
