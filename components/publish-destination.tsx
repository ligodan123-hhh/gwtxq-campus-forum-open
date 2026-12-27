import Link from "next/link";
import { PenLine } from "lucide-react";
import type { ReactNode } from "react";

/** Presentation shared by local preview and the real publishing workflow. */
export function PublishDestination({ name, typeControl, description, action }: {
  name: string;
  typeControl: ReactNode;
  description: string;
  action?: ReactNode;
}) {
  return <section className="rounded-[16px] border border-border/60 bg-card px-3 py-2" aria-label="发布目的地">
    <div className="flex min-h-11 items-center gap-3">
      <PenLine className="size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1"><p className="text-[11px] text-muted-foreground">发布到</p><p className="truncate text-sm font-semibold">{name}</p></div>
      {typeControl}
    </div>
    <div className="mt-1 flex flex-wrap items-start gap-x-3 border-t border-border/40">
      <details className="min-w-0 flex-1">
        <summary className="min-h-11 cursor-pointer py-3 text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">发布说明</summary>
        <p className="pb-2 text-xs leading-5 text-muted-foreground">{description}</p>
        <p className="pb-3 text-xs leading-5 text-muted-foreground">发布即表示你愿意遵守<Link href="/community-guidelines" prefetch={false} className="mx-1 font-semibold text-primary hover:underline">社区规范</Link>；转载、AI 内容和来源说明请如实标注。</p>
      </details>
      {action}
    </div>
  </section>;
}
