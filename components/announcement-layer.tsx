"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, Check, Megaphone, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { Button } from "@/components/ui/button";
import { useActiveAnnouncements } from "@/hooks/use-announcements";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { apiRequest } from "@/lib/api-client";
import { AnnouncementBody } from "@/components/announcement-body";
import { announcementTargetsPlacement } from "@/lib/announcements";
import { appBootstrapQueryKey } from "@/hooks/use-app-bootstrap";
import type { AppBootstrapViewModel, CurrentPolicyResponse } from "@/lib/app-bootstrap";
import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";

export function AnnouncementLayer() {
  const announcements = useActiveAnnouncements();
  const bootstrap = useAppBootstrap();
  const databaseBackend = useDatabaseBackend();
  const queryClient = useQueryClient();
  const [anonymousDismissed, setAnonymousDismissed] = useState<string[]>([]);
  useEffect(() => {
    try {
      setAnonymousDismissed(
        JSON.parse(localStorage.getItem("gdufs-anonymous-announcements-v1") ?? "[]") as string[],
      );
    } catch {
      setAnonymousDismissed([]);
    }
  }, []);
  const policy = useQuery({
    queryKey: ["policies", "current"],
    queryFn: () =>
      apiRequest<CurrentPolicyResponse>("/api/policies/current"),
    enabled: databaseBackend && bootstrap.isSuccess,
    initialData: () =>
      bootstrap.data?.policies ??
      queryClient.getQueryData<AppBootstrapViewModel>(appBootstrapQueryKey)
        ?.policies,
    initialDataUpdatedAt: () =>
      queryClient.getQueryState(appBootstrapQueryKey)?.dataUpdatedAt,
    staleTime: 30_000,
  });
  const acknowledgePolicy = useMutation({
    mutationFn: (input: { policyVersionId: string; policyKey: "terms" | "privacy" | "community_guidelines" }) =>
      apiRequest("/api/policies/current", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["policies", "current"] }),
  });
  const pendingPolicy = bootstrap.data?.authenticated
    ? policy.data?.policies?.find((item) => item.requiresAcknowledgement && !item.acknowledged) ??
      (policy.data?.policy?.requiresAcknowledgement && !policy.data.acknowledged
        ? { ...policy.data.policy, policyKey: "community_guidelines" as const, acknowledged: false }
        : null)
    : null;
  const important = announcements.items.find(
    (item) =>
      item.kind === "important" &&
      announcementTargetsPlacement(item, "modal") &&
      !anonymousDismissed.includes(`${item.id}:${item.version}`) &&
      (item.receipt?.version !== item.version || !item.receipt?.dismissedAt),
  );
  const required = pendingPolicy || !bootstrap.data?.authenticated ? undefined : announcements.items.find(
    (item) =>
      item.kind === "required" &&
      announcementTargetsPlacement(item, "modal") &&
      (item.receipt?.version !== item.version || !item.receipt.confirmedAt),
  );
  usePageScrollLock(Boolean(important || required || pendingPolicy));
  function dismissImportantAnnouncement() {
    if (!important) return;
    if (bootstrap.data?.authenticated === false) {
      const key = `${important.id}:${important.version}`;
      const next = [...new Set([...anonymousDismissed, key])].slice(-30);
      setAnonymousDismissed(next);
      localStorage.setItem("gdufs-anonymous-announcements-v1", JSON.stringify(next));
      return;
    }
    announcements.receipt.mutate({ id: important.id, action: "dismiss" });
  }
  useEffect(() => {
    if (!important) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      dismissImportantAnnouncement();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  // The active announcement identity is the dismissal boundary.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [important?.id, important?.version]);

  return (
    <>
      {important ? (
        <div
          data-testid="important-announcement"
          className="fixed inset-0 z-[99] grid place-items-center overflow-y-auto overscroll-contain bg-slate-950/30 px-4 py-6 backdrop-blur-sm [-webkit-overflow-scrolling:touch]"
          onClick={dismissImportantAnnouncement}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="important-announcement-title"
            className="relative w-full max-w-[430px] overflow-hidden rounded-[26px] border border-sky-200/80 bg-card shadow-2xl dark:border-sky-900"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="bg-gradient-to-br from-sky-500/16 via-primary/8 to-transparent px-5 pb-5 pt-6 sm:px-6">
              <span className="grid size-12 place-items-center rounded-[16px] bg-sky-500/15 text-sky-700 dark:text-sky-300">
                <Megaphone className="size-5" />
              </span>
              <p className="mt-4 text-xs font-bold text-sky-700 dark:text-sky-300">校园同学圈 · 重要公告</p>
              <h2 id="important-announcement-title" className="mt-1 text-[22px] font-black leading-7">
                {important.title}
              </h2>
              <AnnouncementBody className="mt-3 text-sm leading-7 text-muted-foreground">{important.body}</AnnouncementBody>
            </div>
            {important.dismissible ? (
              <button
                type="button"
                className="tap-feedback absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-background/80 text-muted-foreground shadow-sm hover:text-foreground"
                aria-label="关闭重要公告"
                disabled={announcements.receipt.isPending}
                onClick={dismissImportantAnnouncement}
              >
                <X className="size-4" />
              </button>
            ) : null}
            <div className="space-y-2 border-t border-border/60 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:px-6">
              {important.cta ? (
                <Button asChild className="min-h-12 w-full rounded-[14px]">
                  <Link href={important.cta.path}>{important.cta.label}</Link>
                </Button>
              ) : null}
              <Button type="button" variant={important.cta ? "outline" : "default"} className="min-h-12 w-full rounded-[14px]" onClick={dismissImportantAnnouncement}>
                我知道了
              </Button>
            </div>
          </section>
        </div>
      ) : null}

      {required ? (
        <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto overscroll-contain bg-foreground/30 px-4 py-6 backdrop-blur-sm [-webkit-overflow-scrolling:touch]">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="required-announcement-title"
            data-testid="required-announcement"
            className="w-full max-w-[430px] rounded-[24px] border border-border/70 bg-card p-5 shadow-2xl sm:p-6"
          >
            <span className="grid size-11 place-items-center rounded-[14px] bg-amber-500/12 text-amber-700 dark:text-amber-300">
              <AlertTriangle className="size-5" />
            </span>
            <p className="mt-4 text-xs font-bold text-amber-700 dark:text-amber-300">
              需要你确认后继续
            </p>
            <h2 id="required-announcement-title" className="mt-1 text-xl font-black">
              {required.title}
            </h2>
            <AnnouncementBody className="mt-3 text-sm leading-7 text-muted-foreground">{required.body}</AnnouncementBody>
            <p className="mt-4 rounded-[13px] bg-secondary/45 px-3 py-2.5 text-xs leading-5 text-muted-foreground">
              确认记录仅用于证明你已看到本次重大更新，不代表你放弃法定权利。
            </p>
            {required.cta ? (
              <Button asChild variant="outline" className="mt-4 min-h-11 w-full rounded-[13px]">
                <Link href={required.cta.path}>{required.cta.label}</Link>
              </Button>
            ) : null}
            <Button
              type="button"
              className="mt-2 min-h-12 w-full rounded-[14px]"
              disabled={announcements.receipt.isPending}
              onClick={() =>
                announcements.receipt.mutate({
                  id: required.id,
                  action: "confirm",
                })
              }
            >
              <Check className="size-4" />
              {announcements.receipt.isPending ? "正在记录" : "我已阅读并继续"}
            </Button>
          </section>
        </div>
      ) : null}

      {pendingPolicy ? (
        <div className="fixed inset-0 z-[101] grid place-items-center overflow-y-auto overscroll-contain bg-foreground/30 px-4 py-6 backdrop-blur-sm [-webkit-overflow-scrolling:touch]">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="policy-acknowledgement-title"
            data-testid="policy-acknowledgement"
            className="w-full max-w-[430px] rounded-[24px] border border-border/70 bg-card p-5 shadow-2xl sm:p-6"
          >
            <span className="grid size-11 place-items-center rounded-[14px] bg-primary/12 text-primary">
              <Megaphone className="size-5" />
            </span>
            <p className="mt-4 text-xs font-bold text-primary">
              {pendingPolicy.policyKey === "terms" ? "用户协议" : pendingPolicy.policyKey === "privacy" ? "隐私政策" : "社区规范"}重大更新 · 版本 {pendingPolicy.version}
            </p>
            <h2 id="policy-acknowledgement-title" className="mt-1 text-xl font-black">
              {pendingPolicy.title}
            </h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              {pendingPolicy.summary || "请阅读最新社区规范后继续使用。"}
            </p>
            <Button asChild variant="outline" className="mt-4 min-h-11 w-full rounded-[13px]">
              <Link href={pendingPolicy.policyKey === "terms" ? "/terms" : pendingPolicy.policyKey === "privacy" ? "/privacy" : "/community-guidelines"}>阅读完整内容</Link>
            </Button>
            <Button
              type="button"
              className="mt-2 min-h-12 w-full rounded-[14px]"
              disabled={acknowledgePolicy.isPending}
              onClick={() => acknowledgePolicy.mutate({ policyVersionId: pendingPolicy.id, policyKey: pendingPolicy.policyKey })}
            >
              <Check className="size-4" />
              {acknowledgePolicy.isPending ? "正在记录" : "我已阅读并继续"}
            </Button>
          </section>
        </div>
      ) : null}
    </>
  );
}
