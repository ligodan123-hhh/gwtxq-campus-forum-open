"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock3,
  LoaderCircle,
  MessageCircle,
  PackageOpen,
  ShieldCheck,
  Sparkles,
  Search,
  UsersRound,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";

import {
  ActionConfirmSheet,
  type ActionConfirmAccent,
  type ActionConfirmSummary,
} from "@/components/action-confirm-sheet";
import { MockSheet } from "@/components/mock-sheet";
import { usePlatformRuntime } from "@/components/platform-runtime-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  createWorkflowTaskViewModel,
  type WorkflowActionPresentation,
  type WorkflowApiItem,
} from "@/lib/workflow-view-model";
import type { LostWorkflowKind, WorkflowType } from "@/lib/workflow-state-machine";

type Props = {
  postId: string;
  type: WorkflowType;
  status: string;
  owner: boolean;
  featureData: Record<string, unknown>;
  postTitle?: string;
  onNotice: (message: string) => void;
  primaryActionContainer?: HTMLElement | null;
};

const createLabels: Record<WorkflowType, string> = {
  market: "感兴趣，联系卖家",
  errand: "响应这条需求",
  skills: "预约并联系",
  buddy: "申请加入",
  lost: "提交并联系",
};

/** 每种功能圈协作的主题色：与功能圈详情页保持一致，体现差异性。 */
const workflowAccent: Record<WorkflowType, ActionConfirmAccent> = {
  market: "gold",
  errand: "coral",
  skills: "blue",
  buddy: "teal",
  lost: "mint",
};

const workflowIcon: Record<WorkflowType, LucideIcon> = {
  market: PackageOpen,
  errand: Sparkles,
  skills: WandSparkles,
  buddy: UsersRound,
  lost: Search,
};

const workflowTypeLabel: Record<WorkflowType, string> = {
  market: "闲置流转",
  errand: "校园即时互助",
  skills: "技能预约",
  buddy: "搭子活动",
  lost: "失物互助",
};

const createDescription: Record<WorkflowType, string> = {
  market: "确认后会建立与卖家的协作聊天，建议在聊天中约定校内当面交付。",
  errand: "响应会先交给发起人确认；对方接受后才会建立协作聊天。",
  skills: "填写期望时间和留言，服务者确认后才进入进行中。",
  buddy: "申请会先交给发起人确认；接受后才会进入本次搭子小队聊天。",
  lost: "请提供只有真实失主或知情同学才知道的核对信息。",
};

/** 手机底部常驻条上的一句话提示：让人知道点了之后会发生什么 */
const createHint: Record<WorkflowType, string> = {
  market: "确认后建立与卖家的聊天",
  errand: "发起人接受后建立协作聊天",
  skills: "服务者确认后进入进行中",
  buddy: "发起人接受后进入小队聊天",
  lost: "核对信息只有发布者能看到",
};

/**
 * 主操作在手机上常驻屏幕底部（详情页没有底部导航），平板及以上回到正文里。
 * 只渲染一份按钮，不会出现两个同名按钮。
 */
function StickyPrimaryAction({
  hint,
  label,
  children,
  container,
}: {
  hint: string;
  label: string;
  children: ReactNode;
  container?: HTMLElement | null;
}) {
  if (container === null) return null;
  const content = (
    <div
      data-sticky-primary-action="true"
      className={container ? "mb-2 border-b border-border/60 pb-2" : "max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:border-t max-sm:border-border/60 max-sm:bg-background max-sm:px-4 max-sm:pb-[calc(env(safe-area-inset-bottom)+.75rem)] max-sm:pt-2.5 max-sm:shadow-[0_-8px_24px_rgba(23,32,29,.08)]"}
    >
      <div className="mx-auto grid w-full max-w-[520px] gap-1.5 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-3">
        <p className="min-w-0 sm:hidden">
          <span className="block truncate text-[13px] font-bold text-foreground">{label}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{hint}</span>
        </p>
        {children}
      </div>
    </div>
  );
  return container ? createPortal(content, container) : content;
}

function textValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

/** 根据功能圈类型与 featureData 生成操作摘要，让用户在确认前看清自己在做什么。 */
function buildCreateSummary(
  type: WorkflowType,
  postTitle: string | undefined,
  featureData: Record<string, unknown>,
): ActionConfirmSummary[] {
  const summary: ActionConfirmSummary[] = [];
  if (postTitle) {
    summary.push({ label: "内容", value: postTitle });
  }
  summary.push({ label: "类型", value: workflowTypeLabel[type] });

  if (type === "market") {
    const price = textValue(featureData.price);
    const location = textValue(featureData.location);
    if (price) summary.push({ label: "价格", value: price });
    if (location) summary.push({ label: "交付地", value: location });
  } else if (type === "errand") {
    const reward = textValue(featureData.reward);
    const location = textValue(featureData.location);
    if (reward) summary.push({ label: "酬谢", value: reward });
    else summary.push({ label: "互助方式", value: "无偿互助" });
    if (location) summary.push({ label: "交接地点", value: location });
  } else if (type === "skills") {
    const serviceMode = textValue(featureData.serviceMode);
    const price = textValue(featureData.price);
    if (serviceMode) summary.push({ label: "服务方式", value: serviceMode });
    if (price) summary.push({ label: "价格", value: price });
  } else if (type === "buddy") {
    const time = textValue(featureData.time);
    const location = textValue(featureData.location);
    if (time) summary.push({ label: "时间", value: time });
    if (location) summary.push({ label: "地点", value: location });
  } else if (type === "lost") {
    const location = textValue(featureData.location);
    const time = textValue(featureData.time);
    if (location) summary.push({ label: "地点", value: location });
    if (time) summary.push({ label: "时间", value: time });
  }
  return summary;
}

function actionSummary(
  presentation: WorkflowActionPresentation,
  workflow: WorkflowApiItem | undefined,
): ActionConfirmSummary[] {
  const summary: ActionConfirmSummary[] = [];
  summary.push({ label: "操作", value: presentation.label });
  if (workflow?.post.title) {
    summary.push({ label: "内容", value: workflow.post.title });
  }
  if (workflow?.entityType) {
    summary.push({ label: "类型", value: workflowTypeLabel[workflow.entityType] });
  }
  return summary;
}

function lostKind(featureData: Record<string, unknown>): LostWorkflowKind {
  return featureData.kind === "found" ? "claim" : "clue";
}

export function ServerWorkflowActions({
  postId,
  type,
  status,
  owner,
  featureData,
  postTitle,
  onNotice,
  primaryActionContainer,
}: Props) {
  const platformRuntime = usePlatformRuntime();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [composerOpen, setComposerOpen] = useState(false);
  const [createConfirmOpen, setCreateConfirmOpen] = useState(false);
  const [preferredTime, setPreferredTime] = useState("");
  const [note, setNote] = useState("");
  const [verification, setVerification] = useState("");
  const [confirmAction, setConfirmAction] = useState<WorkflowActionPresentation | null>(null);
  const [reasonAction, setReasonAction] = useState<WorkflowActionPresentation | null>(null);
  const [reason, setReason] = useState("");

  const accent = workflowAccent[type] ?? "ink";
  const SceneIcon = workflowIcon[type] ?? Sparkles;
  const sceneIconNode: ReactNode = <SceneIcon className="size-6" />;

  const workflow = useQuery({
    queryKey: ["workflow", "post", postId],
    queryFn: () => apiRequest<WorkflowApiItem | null>(`/api/workflows?postId=${postId}`),
  });
  const view = workflow.data ? createWorkflowTaskViewModel(workflow.data) : null;

  async function refreshWorkflow(message: string) {
    onNotice(message);
    setComposerOpen(false);
    setCreateConfirmOpen(false);
    setConfirmAction(null);
    setReasonAction(null);
    setReason("");
    await Promise.all([
      workflow.refetch(),
      queryClient.invalidateQueries({ queryKey: ["workflow-tasks"] }),
      queryClient.invalidateQueries({ queryKey: ["conversations"] }),
      queryClient.invalidateQueries({ queryKey: ["unread-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["post", postId] }),
    ]);
  }

  const create = useMutation({
    mutationFn: () =>
      apiRequest<{ id: string; conversationId: string | null }>("/api/workflows", {
        method: "POST",
        body: JSON.stringify({
          postId,
          type,
          details:
            type === "skills"
              ? { preferredTime: preferredTime.trim(), note: note.trim() }
              : type === "lost"
                ? {
                    lostKind: lostKind(featureData),
                    verification: verification.trim(),
                    note: note.trim(),
                  }
                : undefined,
          idempotencyKey: `workflow-create:${postId}:${crypto.randomUUID()}`,
        }),
      }),
    onSuccess: (created) => {
      if (created.conversationId && type !== "errand" && type !== "buddy") {
        router.push(
          `/messages?mode=chat&conversation=${created.conversationId}&workflow=${created.id}`,
        );
      }
      void refreshWorkflow(
        type === "errand"
          ? "响应已发送，等待发起人接受。"
          : type === "buddy"
            ? "申请已发送，等待发起人接受。"
            : "已建立协作，正在进入聊天。",
      );
    },
    onError: (error) =>
      onNotice(error instanceof ApiClientError ? error.message : "暂时无法发起协作。"),
  });

  const action = useMutation({
    mutationFn: ({
      presentation,
      actionReason,
    }: {
      presentation: WorkflowActionPresentation;
      actionReason?: string;
    }) => {
      if (!workflow.data) throw new Error("workflow missing");
      return apiRequest<{ id: string; conversationId: string | null }>(`/api/workflows/${workflow.data.id}/actions`, {
        method: "POST",
        body: JSON.stringify({
          action: presentation.action,
          reason: actionReason,
          idempotencyKey: `workflow-action:${workflow.data.id}:${presentation.action}:${crypto.randomUUID()}`,
        }),
      });
    },
    onSuccess: (updated, variables) => {
      if (variables.presentation.action === "accept" && updated.conversationId) {
        router.push(
          `/messages?mode=chat&conversation=${updated.conversationId}&workflow=${updated.id}`,
        );
      }
      return refreshWorkflow(`${variables.presentation.label}已同步给双方。`);
    },
    onError: (error) =>
      onNotice(error instanceof ApiClientError ? error.message : "操作失败，请稍后重试。"),
  });

  function beginCreate() {
    if (platformRuntime.readOnly) {
      onNotice(platformRuntime.writeDisabledReason);
      return;
    }
    if (type === "skills" || type === "lost") {
      setComposerOpen(true);
      return;
    }
    // market / errand / buddy：先弹「确定 / 取消」确认卡片，体现差异化主题色。
    setCreateConfirmOpen(true);
  }

  function beginAction(presentation: WorkflowActionPresentation) {
    if (platformRuntime.readOnly) {
      onNotice(platformRuntime.writeDisabledReason);
      return;
    }
    if (presentation.requiresReason) {
      setReason("");
      setReasonAction(presentation);
    } else {
      setConfirmAction(presentation);
    }
  }

  const unavailable = status !== "active";
  const composerValid =
    type === "skills"
      ? preferredTime.trim().length >= 2
      : verification.trim().length >= 4;

  if (workflow.isLoading) {
    return (
      <div
        role="status"
        className="mt-4 flex min-h-14 items-center justify-center gap-2 rounded-[14px] bg-secondary/35 text-sm text-muted-foreground"
      >
        <LoaderCircle className="size-5 animate-spin text-primary" />
        正在确认协作状态
      </div>
    );
  }

  return (
    <section className="mt-4 grid gap-2.5">
      {view ? (
        <>
          <div className="rounded-[18px] border border-primary/10 bg-primary/[0.06] p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-primary">{view.statusLabel}</p>
                <p className="mt-1 text-sm leading-6">{view.nextStep}</p>
              </div>
              <CheckCircle2 className="size-5 shrink-0 text-primary" />
            </div>
          </div>
          {view.raw.conversationId ? (
            <StickyPrimaryAction label={view.statusLabel} hint={view.nextStep} container={primaryActionContainer}>
              <Button asChild className="min-h-11 rounded-[13px] max-sm:px-5">
                <Link prefetch={false}
                  href={`/messages?mode=chat&conversation=${view.raw.conversationId}&workflow=${view.raw.id}`}
                >
                  <MessageCircle className="size-4" />
                  继续协作聊天
                </Link>
              </Button>
            </StickyPrimaryAction>
          ) : null}
          <div className="grid gap-2">
            <Button asChild variant="outline" className="min-h-11 rounded-[13px]">
              <Link prefetch={false} href={`/me/tasks?workflow=${view.raw.id}&from=/posts/${postId}`}>
                <Clock3 className="size-4" />
                查看协作记录
              </Link>
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
          {[view.primaryAction, ...view.secondaryActions]
            .filter((entry): entry is WorkflowActionPresentation => Boolean(entry))
            .map((entry) => (
              <Button
                key={entry.action}
                type="button"
                variant={entry.tone === "danger" ? "destructive" : entry === view.primaryAction ? "default" : "outline"}
                className="min-h-11 rounded-[12px]"
                disabled={platformRuntime.readOnly}
                title={
                  platformRuntime.readOnly
                    ? platformRuntime.writeDisabledReason
                    : undefined
                }
                onClick={() => beginAction(entry)}
              >
                {entry.label}
              </Button>
            ))}
          </div>
        </>
      ) : owner ? (
        <div className="rounded-[15px] bg-secondary/40 p-3 text-center text-sm text-muted-foreground">
          等待同学发起协作，产生真实关系后会进入任务中心。
        </div>
      ) : unavailable ? (
        <div className="rounded-[15px] bg-secondary/40 p-3 text-center text-sm text-muted-foreground">
          这条内容当前不能再发起新的协作。
        </div>
      ) : (
        <StickyPrimaryAction label={workflowTypeLabel[type]} hint={createHint[type]} container={primaryActionContainer}>
        <Button
          type="button"
          className="min-h-11 rounded-[13px] max-sm:px-5"
          disabled={platformRuntime.readOnly || create.isPending}
          title={
            platformRuntime.readOnly
              ? platformRuntime.writeDisabledReason
              : undefined
          }
          onClick={beginCreate}
        >
          {create.isPending ? (
            <>
              <LoaderCircle className="size-4 animate-spin" />
              正在建立协作
            </>
          ) : (
            createLabels[type]
          )}
        </Button>
        </StickyPrimaryAction>
      )}

      {type === "market" ? (
        <p className="rounded-[13px] bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">
          平台只记录购买意向、预留和双方确认，不提供支付、担保或验货服务。
        </p>
      ) : type === "errand" ? (
        <p className="rounded-[13px] bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">
          酬谢由双方线下自行约定；平台不收款、不托管、不担保，也不提供赔付。
        </p>
      ) : type === "lost" ? (
        <p className="rounded-[13px] bg-secondary/40 p-3 text-xs leading-5 text-muted-foreground">
          核对内容只对协作双方可见，请勿填写手机号、学号或证件号码。
        </p>
      ) : null}

      <MockSheet
        open={composerOpen}
        title={type === "skills" ? "提交技能预约" : lostKind(featureData) === "claim" ? "提交认领核对" : "提交失物线索"}
        description={type === "skills" ? "填写期望时间和必要留言，服务者确认后才进入进行中。" : "请提供只有真实失主或知情同学才知道的核对信息。"}
        surface="solid"
        onClose={() => setComposerOpen(false)}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setComposerOpen(false)}>取消</Button>
            <Button
              disabled={
                platformRuntime.readOnly ||
                !composerValid ||
                create.isPending
              }
              title={
                platformRuntime.readOnly
                  ? platformRuntime.writeDisabledReason
                  : undefined
              }
              onClick={() => create.mutate()}
            >
              提交
            </Button>
          </div>
        }
      >
        {type === "skills" ? (
          <label className="grid gap-2 text-sm font-semibold">
            期望时间
            <Input
              value={preferredTime}
              onChange={(event) => setPreferredTime(event.target.value)}
              placeholder="例如：周三 19:00 后"
              maxLength={120}
              className="min-h-11 rounded-[13px]"
            />
          </label>
        ) : (
          <label className="grid gap-2 text-sm font-semibold">
            核对信息
            <Textarea
              value={verification}
              onChange={(event) => setVerification(event.target.value)}
              placeholder={lostKind(featureData) === "claim" ? "描述不公开的物品特征" : "说明你在哪里看到或捡到"}
              maxLength={500}
              className="min-h-28 rounded-[14px]"
            />
          </label>
        )}
        <label className="mt-4 grid gap-2 text-sm font-semibold">
          留言（可选）
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="补充方便对方判断的信息"
            maxLength={500}
            className="min-h-24 rounded-[14px]"
          />
        </label>
        <div className="mt-4 flex gap-2 rounded-[13px] bg-primary/8 p-3 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          信息只用于本次协作核对，不会展示在公开内容里。
        </div>
      </MockSheet>

      <ActionConfirmSheet
        open={createConfirmOpen}
        onClose={() => setCreateConfirmOpen(false)}
        onConfirm={() => create.mutate()}
        title={createLabels[type]}
        description={createDescription[type]}
        accent={accent}
        icon={sceneIconNode}
        confirmLabel={type === "market" ? "确认联系" : type === "errand" ? "发送响应" : "提交申请"}
        cancelLabel="再想想"
        loading={create.isPending}
        summary={buildCreateSummary(type, postTitle, featureData)}
        footnote="平台不介入资金与担保，请保持沟通并选择校内公共区域完成交接。"
      />

      <ActionConfirmSheet
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (confirmAction) action.mutate({ presentation: confirmAction });
        }}
        title={confirmAction?.label ?? "确认操作"}
        description={confirmAction?.description}
        accent={accent}
        icon={sceneIconNode}
        confirmLabel={confirmAction?.label ?? "确认"}
        cancelLabel="取消"
        loading={action.isPending}
        destructive={confirmAction?.tone === "danger"}
        summary={confirmAction ? actionSummary(confirmAction, workflow.data ?? undefined) : undefined}
        footnote="操作会同步给双方，并保留在协作记录中。"
      />

      <MockSheet
        open={Boolean(reasonAction)}
        title={reasonAction?.label ?? "说明原因"}
        description="原因会保留在双方协作记录中。"
        surface="solid"
        onClose={() => setReasonAction(null)}
        footer={reasonAction ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setReasonAction(null)}>取消</Button>
            <Button
              variant="destructive"
              disabled={
                platformRuntime.readOnly ||
                reason.trim().length < 2 ||
                action.isPending
              }
              onClick={() => action.mutate({ presentation: reasonAction, actionReason: reason.trim() })}
            >
              确认提交
            </Button>
          </div>
        ) : null}
      >
        <Textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="简单说明原因（至少 2 个字）"
          maxLength={300}
          className="min-h-28 rounded-[14px]"
        />
      </MockSheet>
    </section>
  );
}
