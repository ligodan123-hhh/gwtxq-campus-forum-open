"use client";

import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";

export function RouteErrorView({
  retry,
  title = "页面暂时没有加载成功",
  description = "可能是网络短暂波动。你可以重新加载，刚才已保存的草稿和设置不会因此丢失。",
}: {
  retry: () => void;
  title?: string;
  description?: string;
}) {
  return (
    <main className="flex min-h-[68dvh] items-center justify-center px-5 py-12 text-center">
      <div className="w-full max-w-sm rounded-[24px] border border-border/55 bg-card p-6 shadow-cardA">
        <span className="mx-auto grid size-14 place-items-center rounded-[18px] bg-amber-500/10 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="size-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-black">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <Button variant="outline" className="min-h-11 rounded-[14px]" asChild>
            <Link href="/" prefetch={false}><Home className="size-4" />回到首页</Link>
          </Button>
          <Button className="min-h-11 rounded-[14px]" onClick={retry}>
            <RotateCcw className="size-4" />重新加载
          </Button>
        </div>
      </div>
    </main>
  );
}
