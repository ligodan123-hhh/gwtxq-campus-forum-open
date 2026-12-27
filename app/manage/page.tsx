import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { ManagementModeClient } from "@/components/management-mode-client";
import { privatePageMetadata } from "@/lib/public-metadata";
import { getSessionViewer } from "@/lib/server/auth/session";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import {
  getManagementContext,
  getManagementWorkspace,
} from "@/lib/server/management-authorization";

export const metadata: Metadata = privatePageMetadata(
  "管理工作台 - 校园同学圈",
);

function ManagementUnavailable({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[720px] px-4 pb-[calc(env(safe-area-inset-bottom)+3rem)] pt-4 sm:px-6">
      <header className="flex min-h-12 items-center gap-3">
        <Link
          href="/me"
          aria-label="返回我的页面"
          className="tap-feedback grid size-11 shrink-0 place-items-center rounded-full text-foreground transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-bold">管理我的圈子</h1>
          <p className="text-xs text-muted-foreground">
            管理你实际负责的圈子和圈内内容
          </p>
        </div>
      </header>
      <section className="mt-8 rounded-[18px] border border-border bg-card p-6 text-center">
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {description}
        </p>
        <Link
          href="/me"
          className="tap-feedback mx-auto mt-5 inline-flex min-h-11 items-center justify-center rounded-[14px] bg-primary px-5 text-sm font-semibold text-primary-foreground"
        >
          返回我的页面
        </Link>
      </section>
    </main>
  );
}

export default async function ManagementPage() {
  if (!isDatabaseConfigured()) {
    return (
      <ManagementUnavailable
        title="管理功能暂时不可用"
        description="当前无法读取你的管理职责，请稍后再试。"
      />
    );
  }

  const viewer = await getSessionViewer();
  const context = viewer
    ? await getManagementContext(viewer.user.id, { includePlatform: false })
    : null;
  if (!viewer || !context?.hasManagementAccess) {
    return (
      <ManagementUnavailable
        title="当前没有可用的管理身份"
        description="这里只展示真实圈主或圈子管理员职责；认证、徽章和付费权益不会授予管理权限。"
      />
    );
  }

  const workspace = await getManagementWorkspace(viewer.user.id, {
    includePlatform: false,
  });
  return (
    <ManagementModeClient
      initialContext={context}
      initialWorkspace={workspace}
    />
  );
}
