"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  CircleSlash,
  Clock3,
  MessageCircle,
  PackageCheck,
  Search,
} from "lucide-react";

import { MobileShell } from "@/components/mobile-shell";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WorkflowProgress } from "@/components/workflow-progress";
import { useMockStore } from "@/hooks/use-mock-store";
import {
  getTaskCenterItems,
  type ExpirableStatus,
} from "@/lib/mock-store";
import {
  createMockTaskWorkflowViewModel,
  type TaskWorkflowAction,
  type TaskWorkflowBucket,
  type TaskWorkflowViewModel,
} from "@/lib/task-workflows";
import { cn } from "@/lib/utils";
import { sanitizeInternalHref } from "@/lib/navigation";

const sections: Array<{
  key: TaskWorkflowBucket;
  title: string;
  empty: string;
}> = [
  { key: "pending", title: "待我处理", empty: "目前没有等待你确认的事项。" },
  { key: "active", title: "协作中", empty: "目前没有正在进行的协作。" },
  { key: "completed", title: "已结束", empty: "双方确认完成或已经结束的记录会保留在这里。" },
];

function actionVariant(action: TaskWorkflowAction) {
  if (action.tone === "danger") return "destructive" as const;
  if (action.tone === "secondary") return "outline" as const;
  return "default" as const;
}

export function TaskCenterClient() {
  const searchParams = useSearchParams();
  const backHref = sanitizeInternalHref(searchParams.get("from")) ?? "/me";
  const initialWorkflowId = searchParams.get("workflow");
  const {
    state,
    updateFunctionPostStatus,
    updateErrandStatus,
    leaveBuddyMatch,
    updateLostFoundStatus,
    delistMarketItem,
    relistMarketItem,
    submitWorkflowReview,
    acceptMarketPurchase,
    confirmMarketHandoff,
    confirmMarketReceipt,
    cancelMarketPurchase,
    markErrandDelivered,
    confirmErrandCompletion,
    cancelErrandWorkflow,
    acceptLostFoundCase,
    markLostFoundHandoff,
    completeLostFoundCase,
    actOnMockWorkflow,
  } = useMockStore();
  const [active, setActive] = useState<TaskWorkflowBucket>("pending");
  const [detail, setDetail] = useState<TaskWorkflowViewModel | null>(null);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<{
    title: string;
    description: string;
    action: () => void;
  } | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    featureType: "errand" | "skills";
    postId: string;
    revieweeId: string;
  } | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reasonAction, setReasonAction] = useState<{
    workflow: TaskWorkflowViewModel;
    action: TaskWorkflowAction;
  } | null>(null);
  const [reason, setReason] = useState("");
  const initialBucketResolved = useRef(false);
  const initialWorkflowResolved = useRef(false);

  const workflows = useMemo(
    () => Object.values(getTaskCenterItems(state, state.profile.id))
      .flat()
      .map((item) => createMockTaskWorkflowViewModel(state, item, state.profile.id)),
    [state],
  );
  const items = workflows.filter((item) => item.bucket === active);
  const activeSection = sections.find((item) => item.key === active) ?? sections[0];

  useEffect(() => {
    if (initialWorkflowResolved.current || !initialWorkflowId || !workflows.length) return;
    initialWorkflowResolved.current = true;
    const target = workflows.find((workflow) => workflow.id === initialWorkflowId);
    if (!target) return;
    initialBucketResolved.current = true;
    setActive(target.bucket);
    setDetail(target);
  }, [initialWorkflowId, workflows]);

  useEffect(() => {
    if (initialBucketResolved.current || !workflows.length) return;
    initialBucketResolved.current = true;
    const firstNonEmpty = sections.find((section) =>
      workflows.some((workflow) => workflow.bucket === section.key),
    );
    if (firstNonEmpty) setActive(firstNonEmpty.key);
  }, [workflows]);

  function runAction(message: string, action: () => void) {
    action();
    setNotice(message);
    setDetail(null);
  }

  function executeAction(
    workflow: TaskWorkflowViewModel,
    action: TaskWorkflowAction,
    actionReason = "",
  ) {
    switch (action.id) {
      case "accept_market_intent":
        if (action.participantId) runAction("已接受购买意向，商品进入预留状态。", () => acceptMarketPurchase(workflow.id, action.participantId!));
        return;
      case "confirm_market_handoff":
        runAction("已确认线下交付，等待买家核对。", () => confirmMarketHandoff(workflow.id));
        return;
      case "confirm_market_receipt":
        runAction("双方已确认，本次闲置流转完成。", () => confirmMarketReceipt(workflow.id));
        return;
      case "cancel_market":
        runAction("这次购买意向已取消。", () => cancelMarketPurchase(workflow.id));
        return;
      case "delist_market":
        runAction("商品已下架。", () => delistMarketItem(workflow.id));
        return;
      case "relist_market":
        runAction("商品已重新上架。", () => relistMarketItem(workflow.id));
        return;
      case "review": {
        const record = state.workflows.find((item) => item.id === workflow.id);
        if (
          record?.participantId &&
          ["errand", "skills"].includes(record.entityType)
        ) {
          setReviewTarget({
            featureType: record.entityType as "errand" | "skills",
            postId: record.entityId,
            revieweeId:
              record.ownerId === state.profile.id
                ? record.participantId
                : record.ownerId,
          });
          setDetail(null);
        } else {
          setNotice("这类协作不需要评价，完成记录已正常保留。");
        }
        return;
      }
      case "cancel_errand":
        if (workflow.role === "发布者" || workflow.role === "owner") {
          runAction("跑腿任务已取消。", () => updateErrandStatus(workflow.id, "已取消"));
        } else {
          runAction("你已退出任务，任务会重新开放。", () => cancelErrandWorkflow(workflow.id));
        }
        return;
      case "mark_errand_delivered":
        runAction("已提交完成，等待发布者确认。", () => markErrandDelivered(workflow.id));
        return;
      case "confirm_errand":
        runAction("跑腿任务已由双方确认完成。", () => confirmErrandCompletion(workflow.id));
        return;
      case "leave_buddy":
        runAction("已退出这个搭子。", () => leaveBuddyMatch(workflow.id));
        return;
      case "accept_lost_case":
        if (action.targetId) runAction("已采纳并通知对方。", () => acceptLostFoundCase(action.targetId!));
        return;
      case "mark_lost_handoff":
        if (action.targetId) runAction("已标记物品交还，等待对方确认。", () => markLostFoundHandoff(action.targetId!));
        return;
      case "complete_lost_case":
        if (action.targetId) runAction("失物互助流程已完成。", () => completeLostFoundCase(action.targetId!));
        return;
      case "close_lost":
        runAction("失物信息已关闭。", () => updateLostFoundStatus(workflow.id, "已关闭"));
        return;
      case "toggle_skill": {
        const next = workflow.statusLabel.includes("暂停") ? "active" : "暂停接单";
        runAction(next === "active" ? "技能服务已恢复展示。" : "技能服务已暂停接单。", () => updateFunctionPostStatus(workflow.id, next as ExpirableStatus));
        return;
      }
      case "workflow_action":
        if (action.targetId && action.workflowAction) {
          runAction(`${action.label}已记录，双方任务状态已同步。`, () =>
            actOnMockWorkflow(action.targetId!, action.workflowAction!, actionReason),
          );
        }
        return;
    }
  }

  function requestAction(workflow: TaskWorkflowViewModel, action: TaskWorkflowAction) {
    if (
      action.id === "workflow_action" &&
      action.workflowAction &&
      ["cancel", "leave"].includes(action.workflowAction)
    ) {
      setDetail(null);
      setReason("");
      setReasonAction({ workflow, action });
      return;
    }
    if (action.confirmTitle) {
      setConfirm({
        title: action.confirmTitle,
        description: action.confirmDescription ?? "确认继续这个操作？",
        action: () => executeAction(workflow, action),
      });
      return;
    }
    executeAction(workflow, action);
  }

  const bucketTone: Record<TaskWorkflowBucket, string> = {
    pending: "bg-[var(--tint-coral)] text-[var(--tint-coral-text)] border border-[var(--tint-coral-border)]",
    active: "bg-[var(--tint-blue)] text-[var(--tint-blue-text)] border border-[var(--tint-blue-border)]",
    completed: "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]",
  };

  const kindTone: Record<string, string> = {
    market: "bg-[var(--tint-gold)] text-[#6b4d0a] border border-[var(--tint-gold-border)]",
    errand: "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]",
    lost: "bg-[var(--tint-blue)] text-[var(--tint-blue-text)] border border-[var(--tint-blue-border)]",
    buddy: "bg-[var(--tint-coral)] text-[var(--tint-coral-text)] border border-[var(--tint-coral-border)]",
    skills: "bg-[var(--tint-teal)] text-[var(--tint-teal-text)] border border-[var(--tint-teal-border)]",
  };

  return (
    <MobileShell>
      <div className="mx-auto grid w-full max-w-[520px] gap-4 px-4 pb-28 pt-4">
        <header className="sticky top-0 z-20 -mx-4 flex h-14 items-center justify-between border-b border-border/60 bg-background px-4">
          <Button asChild variant="ghost" size="icon" className="rounded-full border border-border/40 bg-background/70 shadow-sm" aria-label="返回我的页面">
            <Link href={backHref}><ArrowLeft className="size-5" /></Link>
          </Button>
          <h1 className="text-[19px] font-black tracking-tight">我的任务中心</h1>
          <Button asChild variant="ghost" size="icon" className="rounded-full border border-border/40 bg-background/70 shadow-sm" aria-label="去功能圈">
            <Link href="/circles?tab=features"><Search className="size-5" /></Link>
          </Button>
        </header>

        <section className="rounded-[20px] bg-primary/[0.06] p-4">
          <p className="text-[14px] font-extrabold">这里只显示当前一步</p>
          <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
            完整流程放在详情里。闲置只记录购买意向和线下交付，不包含平台支付。
          </p>
        </section>

        <nav className="grid grid-cols-3 rounded-[16px] bg-secondary/60 p-1" aria-label="任务状态">
          {sections.map((section) => (
            <button
              key={section.key}
              type="button"
              className={cn(
                "press min-h-12 rounded-[12px] px-2 text-[13px] font-bold transition-colors",
                active === section.key
                  ? "bg-card text-foreground shadow-sm"
                  : "text-foreground/60 hover:text-foreground/80",
              )}
              onClick={() => setActive(section.key)}
            >
              {section.title}
              {workflows.filter((item) => item.bucket === section.key).length ? (
                <span className="ml-1.5 inline-flex min-w-[20px] justify-center rounded-full bg-background/30 px-1.5 py-0.5 tabular-nums text-[11px] font-black">
                  {workflows.filter((item) => item.bucket === section.key).length}
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        {notice ? (
          <div role="status" className="accent-card border-2 border-[var(--tint-teal-border)] bg-[var(--tint-teal)] p-3.5 text-[13px] font-bold text-[var(--tint-teal-text)]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-4" />
              {notice}
            </div>
          </div>
        ) : null}

        <section className="grid gap-3">
          {items.length ? items.map((workflow) => (
            <article key={`${workflow.type}-${workflow.id}-${workflow.source}`} className="rounded-[20px] border border-border/60 bg-card p-4">
              <div className="flex min-w-0 items-start gap-3">
                <span className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-[15px] text-sm font-black",
                  kindTone[workflow.type] ?? "bg-secondary text-foreground",
                )}>
                  {workflow.type === "market" ? "物" : workflow.type === "errand" ? "跑" : workflow.type === "lost" ? "寻" : workflow.type === "buddy" ? "搭" : "技"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="font-semibold">{workflow.source}</span>
                    <span>·</span>
                    <span>{workflow.role === "发布者" || workflow.role === "owner" ? "我发布的" : "我参与的"}</span>
                  </div>
                  <h2 className="mt-1 line-clamp-2 text-[15px] font-bold leading-6">{workflow.title}</h2>
                </div>
                <Badge className={cn("rounded-[10px] px-2.5 py-1 text-[11px] font-bold", bucketTone[workflow.bucket])}>
                  {workflow.statusLabel}
                </Badge>
              </div>

              <div className="mt-3.5 rounded-[16px] bg-secondary/60 px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-primary">
                  <Clock3 className="size-3.5" />下一步
                </div>
                <p className="mt-1 text-[13px] leading-6 font-medium">{workflow.nextStep}</p>
              </div>

              <div className="mt-3.5 flex items-center gap-2">
                {workflow.conversationHref ? (
                  <Button asChild size="sm" className="press min-h-11 rounded-[14px] bg-primary text-primary-foreground">
                    <Link href={workflow.conversationHref}>
                      <MessageCircle className="size-4" />
                      协作聊天
                    </Link>
                  </Button>
                ) : workflow.primaryAction ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={actionVariant(workflow.primaryAction)}
                    className="h-10 rounded-[14px] shadow-glowA"
                    onClick={() => requestAction(workflow, workflow.primaryAction!)}
                  >
                    {workflow.primaryAction.id.includes("confirm") ? <CheckCircle2 className="size-4" /> : null}
                    {workflow.primaryAction.label}
                  </Button>
                ) : (
                  <Button asChild size="sm" className="h-10 rounded-[14px]">
                    <Link href={workflow.detailHref}>查看事项</Link>
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" className="h-10 ml-auto rounded-[14px]" onClick={() => setDetail(workflow)}>
                  查看流程
                </Button>
              </div>
            </article>
          )) : (
            <div className="accent-card p-8 text-center border-dashed border-2">
              <div className="mx-auto flex size-16 items-center justify-center rounded-[22px] bg-secondary/50 text-muted-foreground">
                <CircleSlash className="size-8" />
              </div>
              <p className="mt-4 text-[15px] font-black">{activeSection.empty}</p>
              <Button asChild className="mt-5 h-12 rounded-[16px] shadow-glowA"><Link href="/circles?tab=features">去功能圈看看</Link></Button>
            </div>
          )}
        </section>

        <MockSheet
          open={Boolean(detail)}
          title={detail?.title ?? "流程详情"}
          description={detail ? `${detail.source} · ${detail.statusLabel}` : undefined}
          surface="solid"
          onClose={() => setDetail(null)}
          footer={detail ? (
            detail.conversationHref ? (
              <Button asChild className="press min-h-12 w-full rounded-[16px]"><Link href={detail.conversationHref}><MessageCircle className="size-4" />进入协作聊天</Link></Button>
            ) : (
              <Button asChild variant="outline" className="press min-h-12 w-full rounded-[16px]"><Link href={detail.detailHref}>查看内容详情</Link></Button>
            )
          ) : undefined}
        >
          {detail ? (
            <div className="grid gap-4">
              <section className="rounded-[20px] bg-primary/[0.06] p-4">
                <p className="text-xs font-semibold text-muted-foreground">当前需要</p>
                <p className="mt-1 text-sm leading-6">{detail.nextStep}</p>
                {detail.subtitle ? <p className="mt-2 text-xs leading-5 text-muted-foreground">{detail.subtitle}</p> : null}
              </section>
              <section className="rounded-[20px] border border-border/60 bg-card p-4"><WorkflowProgress steps={detail.timeline} /></section>
              <div className="grid gap-2">
                {detail.conversationHref ? <Button asChild variant="outline" className="min-h-11 rounded-[14px]"><Link href={detail.detailHref}>查看内容详情</Link></Button> : null}
                {detail.secondaryActions.map((action) => (
                  <Button key={action.id} type="button" variant={actionVariant(action)} className="min-h-11 rounded-[13px]" onClick={() => requestAction(detail, action)}>{action.label}</Button>
                ))}
              </div>
            </div>
          ) : null}
        </MockSheet>

        <MockDialog
          open={Boolean(confirm)}
          title={confirm?.title ?? ""}
          description={confirm?.description}
          variant="confirm"
          onClose={() => setConfirm(null)}
          actions={(
            <>
              <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(null)}>取消</Button>
              <Button type="button" variant="destructive" size="sm" onClick={() => { confirm?.action(); setConfirm(null); }}>确认</Button>
            </>
          )}
        />

        <MockSheet
          open={Boolean(reasonAction)}
          title={reasonAction?.action.label ?? "说明原因"}
          description="取消或退出会通知对方，并保留在协作时间线中。"
          surface="solid"
          onClose={() => {
            setReasonAction(null);
            setReason("");
          }}
          footer={(
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 rounded-[12px]"
                onClick={() => {
                  setReasonAction(null);
                  setReason("");
                }}
              >
                返回
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-11 rounded-[12px]"
                disabled={reason.trim().length < 2}
                onClick={() => {
                  if (!reasonAction || reason.trim().length < 2) return;
                  executeAction(reasonAction.workflow, reasonAction.action, reason.trim());
                  setReasonAction(null);
                  setReason("");
                }}
              >
                确认提交
              </Button>
            </div>
          )}
        >
          <label className="grid gap-2 text-sm font-semibold">
            简单说明原因
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="例如：时间临时有冲突"
              maxLength={100}
              rows={4}
              className="min-h-28 resize-none rounded-[16px] border border-input bg-background px-3 py-3 text-sm font-normal leading-6 outline-none focus:ring-2 focus:ring-primary/25"
            />
            <span className="text-xs font-normal text-muted-foreground">至少填写 2 个字</span>
          </label>
        </MockSheet>

        <MockDialog
          open={Boolean(reviewTarget)}
          title="评价这次协作"
          description="跑腿与技能协作完成后可提交一次星级评价。"
          onClose={() => { setReviewTarget(null); setReviewRating(5); }}
          actions={(
            <>
              <Button type="button" variant="ghost" size="sm" onClick={() => setReviewTarget(null)}>稍后评价</Button>
              <Button type="button" size="sm" onClick={() => {
                if (reviewTarget) {
                  submitWorkflowReview({
                    ...reviewTarget,
                    rating: reviewRating,
                  });
                }
                setNotice("评价已保存，会用于对应协作徽章的信誉条件。");
                setReviewTarget(null);
                setReviewRating(5);
              }}>提交评价</Button>
            </>
          )}
        >
          <div className="grid gap-3">
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((value) => (
                <button key={value} type="button" aria-label={`${value} 星`} aria-pressed={reviewRating === value} className={cn("flex min-h-11 items-center justify-center rounded-[11px]", value <= reviewRating ? "bg-amber-400/15 text-amber-700" : "bg-secondary text-muted-foreground")} onClick={() => setReviewRating(value)}>
                  <span aria-hidden="true" className="text-lg">★</span>
                </button>
              ))}
            </div>
          </div>
        </MockDialog>
      </div>
    </MobileShell>
  );
}
