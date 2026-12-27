import { Home, SearchX } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { BrandIcon } from "@/components/brand-lockup";
import { cn } from "@/lib/utils";

export function NotFoundContent({ fullPage = false }: { fullPage?: boolean }) {
  return (
    <main
      className={cn(
        "grid place-items-center px-4 py-12",
        fullPage ? "min-h-dvh bg-background" : "min-h-[70dvh]",
      )}
    >
      <section className="w-full max-w-md rounded-[20px] border bg-card p-6 text-center shadow-sm sm:p-8">
        <BrandIcon size={48} className="mx-auto mb-4" priority={fullPage} />
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-300">
          <SearchX className="size-7" aria-hidden="true" />
        </span>
        <p className="mt-5 text-xs font-semibold tracking-[0.18em] text-blue-600 dark:text-blue-300">
          404
        </p>
        <h1 className="mt-2 text-2xl font-bold">没有找到这个页面</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          链接可能已经失效，或者内容已被移动。你可以返回首页，继续浏览同学圈。
        </p>
        <Button asChild className="mt-6 min-h-11 w-full">
          <Link href="/" prefetch={false}>
            <Home className="size-4" aria-hidden="true" />
            回到首页
          </Link>
        </Button>
      </section>
    </main>
  );
}
