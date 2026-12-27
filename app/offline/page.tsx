import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import Link from "next/link";

import { BrandLockup } from "@/components/brand-lockup";

export const metadata: Metadata = {
  title: "离线 · 校园同学圈",
  description: "当前网络不可用，请检查连接后重试。",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 text-center">
      <BrandLockup className="mb-8" />
      <div className="flex size-16 items-center justify-center rounded-[20px] bg-primary/10 text-primary">
        <WifiOff className="size-8" />
      </div>
      <h1 className="mt-5 text-xl font-bold">你现在处于离线状态</h1>
      <p className="mt-2 max-w-[40ch] text-sm leading-6 text-muted-foreground">
        无法连接到网络。已缓存的内容仍可查看，新内容请在恢复网络后加载。
      </p>
      <div className="mt-6 flex items-center gap-3">
        <Link
          href="/"
          className="tap-feedback inline-flex min-h-11 items-center justify-center rounded-[13px] border border-border px-5 text-sm font-medium transition hover:bg-secondary"
        >
          回到首页
        </Link>
        <Link
          href="/offline"
          className="tap-feedback inline-flex min-h-11 items-center justify-center rounded-[13px] bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
        >
          重新加载
        </Link>
      </div>
    </main>
  );
}
