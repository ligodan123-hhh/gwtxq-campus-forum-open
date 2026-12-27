"use client";

import { PackageOpen } from "lucide-react";
import type { ReactNode } from "react";

import { AdminNavigation } from "@/components/admin-navigation";
import { AdminToastHost } from "@/components/admin-polish";
import type { AdminSection } from "@/lib/management";
import { cn } from "@/lib/utils";

export function AdminShell({
  allowedSections,
  roleLabel,
  children,
}: {
  allowedSections: AdminSection[];
  roleLabel: string;
  children: ReactNode;
}) {
  return (
    <div
      className="min-h-dvh bg-background lg:grid lg:grid-cols-[264px_minmax(0,1fr)]"
      data-testid="admin-shell"
    >
      <AdminNavigation
        allowedSections={allowedSections}
        roleLabel={roleLabel}
      />
      <div className="min-w-0">{children}</div>
      <AdminToastHost />
    </div>
  );
}

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-[11px] font-black uppercase tracking-wider text-primary/80">{eyebrow}</p>
        ) : null}
        <h1 className="mt-1 text-[26px] font-black tracking-tight text-foreground">{title}</h1>
        <p className="mt-1.5 max-w-3xl text-[13px] leading-6 text-muted-foreground font-medium">
          {description}
        </p>
      </div>
      {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div> : null}
    </header>
  );
}

export function AdminStatusNotice({
  children,
  tone = "success",
  className,
}: {
  children?: ReactNode;
  tone?: "success" | "danger" | "neutral";
  className?: string;
}) {
  if (!children) return null;
  return (
    <div
      role="status"
      className={cn(
        "rounded-[16px] border px-4 py-3 text-[13px] font-semibold",
        tone === "success" &&
          "border-primary/25 bg-primary/10 text-primary",
        tone === "danger" &&
          "border-destructive/25 bg-destructive/10 text-destructive",
        tone === "neutral" &&
          "border-border bg-card text-muted-foreground",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function AdminSplitView({
  list,
  detail,
  className,
}: {
  list: ReactNode;
  detail: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid min-w-0 gap-5 xl:grid-cols-[380px_minmax(0,1fr)]",
        className,
      )}
    >
      {list}
      {detail}
    </div>
  );
}

export function AdminEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-60 flex-col items-center justify-center rounded-[20px] border border-dashed border-border bg-card/60 px-6 py-12 text-center">
      <div className="flex size-16 items-center justify-center rounded-[20px] bg-secondary text-muted-foreground">
        <PackageOpen className="size-8" />
      </div>
      <p className="mt-4 text-[15px] font-black text-foreground">{title}</p>
      {description ? (
        <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-6 text-muted-foreground font-medium">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
