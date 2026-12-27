"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getFeaturePostDetailHref, getLocalPostDetailHref } from "@/lib/post-routes";
import { cn } from "@/lib/utils";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { isPublishTypePublic } from "@/lib/platform-features";

function publishTypeFromHref(href: string) {
  return new URL(href, "https://gwtxq.invalid").searchParams.get("type");
}

function usePublishActionPublic(href: string) {
  const bootstrap = useAppBootstrap();
  const type = publishTypeFromHref(href);
  return !type || isPublishTypePublic(bootstrap.data?.features, type);
}

export function featureItemHref(id: string) {
  return id.startsWith("local-") ? getLocalPostDetailHref(id) : getFeaturePostDetailHref(id);
}

export function publishHref(type: string, from: string) {
  return `/post/new?type=${type}&from=${encodeURIComponent(from)}`;
}

export function MiniTabs({
  items,
  value,
  onChange,
}: {
  items: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative max-w-full overflow-hidden">
      <div className="frosted-chipbar no-scrollbar overflow-x-auto rounded-full p-1 pl-2 pr-8">
        <div className="flex w-max gap-1">
          {items.map((item) => (
            <button
              key={item}
              type="button"
              className={cn(
                "tap-feedback min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition active:scale-95",
                value === item ? "bg-primary text-primary-foreground shadow-sm" : "bg-transparent text-muted-foreground hover:bg-card/72",
              )}
              onClick={() => onChange(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <span className="pointer-events-none absolute inset-y-1 right-0 w-8 rounded-r-full bg-gradient-to-l from-background/85 to-transparent" />
    </div>
  );
}

export function ModuleIntro({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description: string;
  href: string;
  action: string;
}) {
  const publishPublic = usePublishActionPublic(href);
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="truncate text-[20px] font-semibold">{title}</h2>
        <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
      {publishPublic ? <Button asChild size="sm" className="h-10 shrink-0 rounded-full px-4">
        <Link href={href}>{action}</Link>
      </Button> : null}
    </div>
  );
}

export function FeaturePublishButton({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const publishPublic = usePublishActionPublic(href);
  if (!publishPublic) return null;
  return (
    <Button asChild type="button" variant="secondary" className="mt-4 rounded-full">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

export function EmptyState({ onReset }: { onReset: () => void }) {
  return (
    <div className="rounded-[18px] bg-secondary/28 p-5 text-center">
      <p className="text-base font-semibold">没有匹配内容</p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">换个分类或清空筛选，再看看有没有合适的同学发布。</p>
      <Button type="button" variant="secondary" className="mt-4 rounded-full" onClick={onReset}>清空筛选</Button>
    </div>
  );
}

export function SafetyNote({ children }: { children: string }) {
  return (
    <div className="flex gap-2 rounded-[16px] bg-secondary/35 p-3 text-xs leading-5 text-muted-foreground">
      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
      <span>{children}</span>
    </div>
  );
}
