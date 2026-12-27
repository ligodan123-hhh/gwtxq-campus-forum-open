"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ChevronRight,
  CircleUserRound,
  Clock3,
  ShieldCheck,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type {
  ManagementContextViewModel,
  ManagementWorkspaceResource,
  ManagementWorkspaceViewModel,
} from "@/lib/management";
import { CircleAvatar } from "@/components/circle-avatar";

function resourceIcon(resource: ManagementWorkspaceResource) {
  if (resource.scopeType === "global") return ShieldCheck;
  return CircleUserRound;
}

function ResourceCard({
  resource,
}: {
  resource: ManagementWorkspaceResource;
}) {
  const Icon = resourceIcon(resource);
  return (
    <Link
      href={resource.href}
      className="tap-feedback flex min-h-28 items-start gap-3 rounded-[18px] bg-card p-4 shadow-[var(--card-shadow)] transition hover:-translate-y-0.5"
    >
      {resource.scopeType === "circle" ? (
        <CircleAvatar
          name={resource.name}
          avatarUrl={resource.avatarUrl}
          className="size-11 rounded-[13px]"
        />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-[13px] bg-primary/10 text-primary">
          <Icon className="size-5" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span>
            <strong className="block text-sm">{resource.name}</strong>
            <span className="mt-1 block text-[11px] font-semibold text-primary">
              我的角色 · {resource.roleLabel}
            </span>
          </span>
          {resource.pendingCount > 0 ? (
            <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
              {resource.pendingCount > 99 ? "99+" : resource.pendingCount}
            </span>
          ) : null}
        </span>
        <span className="mt-2 block text-xs leading-5 text-muted-foreground">
          管理范围 · {resource.description}
        </span>
      </span>
      <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

export function ManagementModeClient({
  initialContext,
  initialWorkspace,
}: {
  initialContext: ManagementContextViewModel;
  initialWorkspace: ManagementWorkspaceViewModel;
}) {
  const circles = initialWorkspace.resources.filter(
    (resource) => resource.scopeType === "circle",
  );
  const earliestExpiry = initialContext.scopes
    .map((scope) => scope.expiresAt)
    .filter((value): value is string => Boolean(value))
    .sort()[0];

  return (
    <main
      className="mx-auto min-h-dvh w-full max-w-[860px] px-4 pb-[calc(env(safe-area-inset-bottom)+3rem)] pt-4 sm:px-6"
      data-testid="management-workspace"
    >
      <header className="flex min-h-12 items-center gap-3">
        <Button asChild variant="ghost" size="icon" className="rounded-full">
          <Link href="/me" aria-label="返回我的页面">
            <ArrowLeft className="size-5" />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="text-xl font-bold">管理我的圈子</h1>
          <p className="text-xs text-muted-foreground">
            管理你实际负责的圈子和圈内内容
          </p>
        </div>
      </header>

      <section className="mt-5 flex items-start gap-4 rounded-[20px] bg-card p-4 shadow-[var(--card-shadow)]">
        <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-primary/10 text-primary">
          <ShieldCheck className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-primary">
            圈子资源管理
          </p>
          <h2 className="mt-0.5 text-lg font-bold">
            {initialWorkspace.resources.length} 个管理范围
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
              每项管理权限只在对应圈子内生效
            {initialWorkspace.totalPendingCount
              ? `，当前有 ${initialWorkspace.totalPendingCount} 项待处理`
              : "，当前没有待处理事项"}
            。
          </p>
          {earliestExpiry ? (
            <p className="mt-2 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
              <Clock3 className="size-3.5" />
              最近角色有效至{" "}
              {new Intl.DateTimeFormat("zh-CN", {
                year: "numeric",
                month: "long",
                day: "numeric",
              }).format(new Date(earliestExpiry))}
            </p>
          ) : null}
        </div>
      </section>

      {circles.length ? (
        <section className="mt-6">
          <div className="mb-3">
            <h2 className="text-base font-bold">我管理的圈子</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              圈内成员直接加入，不存在“入圈申请”审批队列。
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {circles.map((resource) => (
              <ResourceCard key={resource.key} resource={resource} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-6 rounded-[16px] bg-secondary/55 px-4 py-3 text-xs leading-5 text-muted-foreground">
        <p className="font-bold text-foreground/75">圈子权限与平台权限彼此独立</p>
        <p className="mt-1">
          这里仅管理你负责的圈子。平台治理后台使用独立工作人员会话与权限，不会因为圈主、认证、徽章或付费权益自动开放。
        </p>
        <p className="mt-1">
          角色撤销或到期后，相关入口和服务端能力会立即失效。
        </p>
      </section>
    </main>
  );
}
