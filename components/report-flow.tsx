"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileWarning,
  ShieldCheck,
} from "lucide-react";

import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { interactionPolicies } from "@/lib/interaction-policy";
import type { ReportTargetType } from "@/lib/reports";
import { cn } from "@/lib/utils";

export type ReportFlowTarget = {
  type: ReportTargetType;
  id: string;
  title: string;
  summary?: string;
};

export type ReportFlowSubmission = {
  reason: string;
  detail: string;
  idempotencyKey: string;
};

export type ReportFlowReceipt = {
  id: string;
  caseId?: string | null;
};

type ReportFlowProps = {
  open: boolean;
  target: ReportFlowTarget | null;
  onClose: () => void;
  onSubmit: (
    input: ReportFlowSubmission,
  ) => Promise<ReportFlowReceipt> | ReportFlowReceipt;
};

const commonReasons = [
  "垃圾广告或引流",
  "骚扰、辱骂或人身攻击",
  "诈骗或交易风险",
  "泄露隐私或敏感信息",
  "违法违规内容",
  "其他问题",
];

const reasonsByTarget: Partial<Record<ReportTargetType, string[]>> = {
  user: [
    "冒充他人或虚假身份",
    "持续骚扰或恶意互动",
    "诈骗或交易风险",
    "发布违法违规内容",
    "其他问题",
  ],
  comment: [
    "辱骂、歧视或人身攻击",
    "垃圾广告或刷屏",
    "诈骗或危险引导",
    "泄露隐私或敏感信息",
    "其他问题",
  ],
  message: [
    "骚扰或威胁",
    "诈骗或可疑交易",
    "不当图片或内容",
    "泄露隐私或敏感信息",
    "其他问题",
  ],
};

function createIdempotencyKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `report-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function ReportFlow({
  open,
  target,
  onClose,
  onSubmit,
}: ReportFlowProps) {
  const reasons = useMemo(
    () => (target ? reasonsByTarget[target.type] ?? commonReasons : commonReasons),
    [target],
  );
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<ReportFlowReceipt | null>(null);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setDetail("");
    setError("");
    setReceipt(null);
    setPending(false);
    setIdempotencyKey(createIdempotencyKey());
  }, [open, target?.id, target?.type]);

  async function submit() {
    if (!reason || !target || pending) return;
    setPending(true);
    setError("");
    try {
      const result = await onSubmit({
        reason,
        detail: detail.trim(),
        idempotencyKey,
      });
      setReceipt(result);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "举报提交失败，请稍后重试。",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <MockSheet
      open={open && Boolean(target)}
      title={receipt ? "举报已提交" : "举报与反馈"}
      description={
        receipt
          ? "平台会独立核查事实，处理进度会保留在安全与反馈中。"
          : "请选择最符合实际情况的原因，并只补充核查所需信息。"
      }
      surface="solid"
      onClose={onClose}
      footer={
        receipt ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-12 rounded-[14px]"
              onClick={onClose}
            >
              完成
            </Button>
            <Button asChild className="min-h-12 rounded-[14px]">
              <Link href="/settings/safety?tab=reports">查看处理进度</Link>
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            className="min-h-12 w-full rounded-[14px]"
            disabled={!reason || pending}
            onClick={() => void submit()}
          >
            {pending ? "正在提交..." : "提交举报"}
          </Button>
        )
      }
    >
      {target ? (
        receipt ? (
          <div className="grid gap-4 py-2 text-center" data-testid="report-receipt">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-500/12 text-emerald-600">
              <CheckCircle2 className="size-7" />
            </span>
            <div>
              <p className="font-semibold">已生成举报记录</p>
              <p className="mt-1 text-xs text-muted-foreground">
                记录编号 {receipt.id}
              </p>
            </div>
            <div className="rounded-[16px] bg-secondary/40 p-3 text-left text-xs leading-5 text-muted-foreground">
              举报是提供核查线索，不会自动删除内容或处罚对方。平台只向你展示必要的处理结果。
            </div>
          </div>
        ) : (
          <div
            className="grid gap-5"
            data-interaction-intent={interactionPolicies.report.intent}
            data-testid="report-flow"
          >
            <section className="rounded-[16px] border border-border/70 bg-secondary/30 p-3">
              <div className="flex items-start gap-2.5">
                <FileWarning className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-muted-foreground">
                    举报对象
                  </p>
                  <p className="mt-1 line-clamp-2 break-words text-sm font-semibold">
                    {target.title}
                  </p>
                  {target.summary ? (
                    <p className="mt-1 line-clamp-2 break-words text-xs leading-5 text-muted-foreground">
                      {target.summary}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-semibold">
                选择举报原因
              </legend>
              {reasons.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={reason === item}
                  className={cn(
                    "tap-feedback flex min-h-12 w-full items-center gap-3 rounded-[14px] border px-3 text-left text-sm transition",
                    reason === item
                      ? "border-primary/45 bg-primary/8 font-semibold text-foreground"
                      : "border-border/70 bg-card text-foreground/80",
                  )}
                  onClick={() => {
                    setReason(item);
                    setError("");
                  }}
                >
                  <span
                    className={cn(
                      "size-4 shrink-0 rounded-full border-[4px]",
                      reason === item
                        ? "border-primary bg-background"
                        : "border-muted bg-background",
                    )}
                  />
                  {item}
                </button>
              ))}
            </fieldset>

            <label className="grid gap-2 text-sm font-semibold">
              补充说明
              <Textarea
                value={detail}
                maxLength={500}
                className="min-h-28 rounded-[15px] bg-card text-sm leading-6"
                placeholder="可选。请描述发生了什么，不要填写学号、证件号、宿舍号等敏感信息。"
                onChange={(event) => {
                  setDetail(event.target.value);
                  setError("");
                }}
              />
              <span className="text-right text-[11px] font-normal text-muted-foreground">
                {detail.length}/500
              </span>
            </label>

            <div className="flex items-start gap-2 rounded-[14px] bg-blue-500/8 p-3 text-xs leading-5 text-blue-700 dark:text-blue-300">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              <p>
                请勿重复提交同一问题。紧急人身安全风险应优先联系校方保卫部门或当地紧急服务。
              </p>
            </div>
            <Link
              href="/community-guidelines"
              className="inline-flex min-h-11 items-center justify-center text-xs font-semibold text-primary hover:underline"
            >
              查看社区规范与处理原则
            </Link>

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[14px] bg-destructive/10 p-3 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {error}
              </div>
            ) : null}
          </div>
        )
      ) : null}
    </MockSheet>
  );
}
