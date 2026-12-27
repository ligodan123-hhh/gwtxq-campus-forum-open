"use client";

import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";

type GrowthToast = { title: string; description: string };

export function GrowthToastLayer() {
  const [toast, setToast] = useState<GrowthToast | null>(null);
  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<GrowthToast>).detail;
      if (detail?.title) setToast(detail);
    };
    window.addEventListener("gdufs:growth-toast", onToast);
    return () => window.removeEventListener("gdufs:growth-toast", onToast);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4_500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="growth-badge-toast"
      className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-1/2 z-[70] flex w-[calc(100%-2rem)] max-w-[390px] -translate-x-1/2 items-start gap-3 rounded-[18px] border border-amber-300/55 bg-card/96 p-3.5 shadow-xl backdrop-blur"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-amber-500/14 text-amber-700 dark:text-amber-300">
        <Sparkles className="size-5" />
      </span>
      <div className="min-w-0 flex-1 py-0.5">
        <p className="text-sm font-bold leading-5">{toast.title}</p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{toast.description}</p>
      </div>
      <button
        type="button"
        aria-label="关闭徽章提示"
        className="tap-feedback -m-1 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground"
        onClick={() => setToast(null)}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
