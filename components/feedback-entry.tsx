"use client";

import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageSquarePlus, Send } from "lucide-react";
import { useMutation } from "@tanstack/react-query";

import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  feedbackCategoryLabels,
  feedbackCategoryOrder,
  type FeedbackCategory,
} from "@/lib/feedback";
import { cn } from "@/lib/utils";

export function FeedbackEntry({
  open: controlledOpen,
  onOpenChange,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
} = {}) {
  const pathname = usePathname();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (value: boolean) => {
    if (onOpenChange) onOpenChange(value);
    setInternalOpen(value);
  };
  const isControlled = controlledOpen !== undefined;
  const [category, setCategory] = useState<FeedbackCategory>("ux");
  const [body, setBody] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const context = useMemo(
    () => ({
      platform:
        typeof navigator !== "undefined"
          ? (navigator.platform ?? "").slice(0, 80)
          : "",
      viewport:
        typeof window !== "undefined"
          ? `${window.innerWidth}x${window.innerHeight}`
          : "",
      language: typeof navigator !== "undefined" ? navigator.language : "",
    }),
    [],
  );

  const submit = useMutation({
    mutationFn: () =>
      apiRequest("/api/feedback", {
        method: "POST",
        body: JSON.stringify({
          category,
          body: body.trim(),
          path: pathname,
          context,
        }),
      }),
    onSuccess: () => {
      setDone(true);
      setBody("");
      window.setTimeout(() => {
        setOpen(false);
        setDone(false);
      }, 1400);
    },
    onError: (cause) =>
      setError(
        cause instanceof ApiClientError
          ? cause.message
          : "提交失败，请稍后再试。",
      ),
  });

  return (
    <>
      {isControlled ? null : (
        <button
          type="button"
          data-testid="feedback-entry"
          aria-label="提交产品反馈"
          onClick={() => {
            setError("");
            setOpen(true);
          }}
          className="tap-feedback fixed right-3 z-40 flex min-h-11 items-center gap-1.5 rounded-full border border-primary/20 bg-card/95 px-3.5 text-[12.5px] font-bold text-primary shadow-lg backdrop-blur max-lg:bottom-[calc(60px+env(safe-area-inset-bottom))] lg:bottom-6"
        >
          <MessageSquarePlus className="size-4" />
          反馈
        </button>
      )}

      <MockSheet
        open={open}
        title="产品反馈"
        description="告诉我们遇到的问题或建议；会自动附带当前页面与版本，不收集私信等隐私内容。"
        surface="solid"
        onClose={() => !submit.isPending && setOpen(false)}
        footer={
          done ? (
            <p className="w-full rounded-[12px] bg-emerald-500/10 px-3 py-3 text-center text-sm font-semibold text-emerald-700">
              已收到，感谢你的反馈。
            </p>
          ) : (
            <Button
              type="button"
              className="w-full"
              disabled={submit.isPending || body.trim().length < 10}
              onClick={() => submit.mutate()}
            >
              <Send className="size-4" />
              {submit.isPending ? "提交中…" : "提交反馈"}
            </Button>
          )
        }
      >
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-2">
            {feedbackCategoryOrder.map((value) => (
              <button
                key={value}
                type="button"
                disabled={submit.isPending}
                onClick={() => setCategory(value)}
                className={cn(
                  "min-h-10 rounded-full px-3.5 text-[12.5px] font-bold transition-colors",
                  category === value
                    ? "bg-primary text-white"
                    : "bg-secondary text-muted-foreground",
                )}
              >
                {feedbackCategoryLabels[value]}
              </button>
            ))}
          </div>
          <Textarea
            value={body}
            disabled={submit.isPending}
            maxLength={2000}
            className="min-h-36 whitespace-pre-wrap"
            placeholder="描述你遇到的问题、复现步骤，或希望改进的地方（至少 10 个字）"
            onChange={(event) => {
              setBody(event.target.value);
              setError("");
            }}
          />
          <p className="text-[11px] text-muted-foreground">
            当前页面：{pathname} · 截图上传将在后续版本支持，上传内容仍会经过安全扫描。
          </p>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </div>
      </MockSheet>
    </>
  );
}
