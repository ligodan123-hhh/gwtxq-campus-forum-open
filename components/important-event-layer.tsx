"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, X } from "lucide-react";
import { useRouter } from "next/navigation";

import { useDatabaseBackend } from "@/components/server-state-provider";
import { Button } from "@/components/ui/button";
import { appBootstrapQueryKey, useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { apiRequest } from "@/lib/api-client";
import type { AppBootstrapViewModel, ImportantPresentation } from "@/lib/app-bootstrap";
import { usePageScrollLock } from "@/hooks/use-page-scroll-lock";

export function ImportantEventLayer() {
  const databaseBackend = useDatabaseBackend();
  const queryClient = useQueryClient();
  const router = useRouter();
  const bootstrap = useAppBootstrap();
  const presentation = useQuery({
    queryKey: ["notifications", "important-presentation"],
    queryFn: () => apiRequest<ImportantPresentation>("/api/notifications/presentation"),
    enabled: databaseBackend && bootstrap.isSuccess,
    initialData: () =>
      bootstrap.data?.importantPresentation ??
      queryClient.getQueryData<AppBootstrapViewModel>(appBootstrapQueryKey)
        ?.importantPresentation,
    initialDataUpdatedAt: () =>
      queryClient.getQueryState(appBootstrapQueryKey)?.dataUpdatedAt,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
  const item = presentation.data?.item ?? null;
  usePageScrollLock(Boolean(item));
  const dismiss = useMutation({
    mutationFn: (id: string) =>
      apiRequest("/api/notifications/presentation", {
        method: "POST",
        body: JSON.stringify({ id }),
      }),
    onSuccess: async () => {
      queryClient.setQueryData(
        ["notifications", "important-presentation"],
        { item: null },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["unread-summary"] }),
      ]);
    },
  });
  useEffect(() => {
    if (!item) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      dismiss.mutate(item.id);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return null;

  const close = () => {
    if (!dismiss.isPending) dismiss.mutate(item.id);
  };
  return (
    <div
      className="fixed inset-0 z-[98] grid place-items-center overflow-y-auto overscroll-contain bg-slate-950/30 px-4 py-6 backdrop-blur-sm [-webkit-overflow-scrolling:touch]"
      data-testid="important-event-presentation"
      onClick={close}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="important-event-title"
        className="relative w-full max-w-[430px] overflow-hidden rounded-[26px] border border-primary/20 bg-card shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="bg-gradient-to-br from-primary/15 via-sky-500/8 to-transparent px-5 pb-5 pt-6 sm:px-6">
          <span className="grid size-12 place-items-center rounded-[16px] bg-primary/12 text-primary">
            <ShieldCheck className="size-5" />
          </span>
          <p className="mt-4 text-xs font-bold text-primary">重要结果通知</p>
          <h2 id="important-event-title" className="mt-1 text-[22px] font-black leading-7">
            {item.title}
          </h2>
          <p className="mt-3 whitespace-pre-line text-sm leading-7 text-muted-foreground">
            {item.body}
          </p>
        </div>
        <button
          type="button"
          aria-label="关闭重要结果通知"
          className="tap-feedback absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-background/80 text-muted-foreground shadow-sm"
          disabled={dismiss.isPending}
          onClick={close}
        >
          <X className="size-4" />
        </button>
        <div className="grid gap-2 border-t border-border/60 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:px-6">
          {item.target ? (
            <Button
              type="button"
              className="min-h-12 rounded-[14px]"
              disabled={dismiss.isPending}
              onClick={() =>
                dismiss.mutate(item.id, {
                  onSuccess: () => router.push(item.target!.href),
                })
              }
            >
              {item.target.label}
            </Button>
          ) : null}
          <Button type="button" variant={item.target ? "ghost" : "default"} className="min-h-11 rounded-[14px]" disabled={dismiss.isPending} onClick={close}>
            我知道了
          </Button>
        </div>
      </section>
    </div>
  );
}
