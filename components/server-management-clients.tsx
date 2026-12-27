"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  MessageCircle,
  Search,
  Star,
} from "lucide-react";

import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { WorkflowProgress } from "@/components/workflow-progress";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { sanitizeInternalHref } from "@/lib/navigation";
import { mergeWorkflowTaskPages, requestPrivateTaskData } from "@/lib/task-pagination";
import {
  createWorkflowTaskViewModel,
  getWorkflowStageLabel,
  type WorkflowActionPresentation,
  type WorkflowApiDetail,
  type WorkflowApiItem,
  type WorkflowTaskBucket,
  type WorkflowTaskViewModel,
} from "@/lib/workflow-view-model";
import type { WorkflowStage } from "@/lib/workflow-state-machine";
import { cn } from "@/lib/utils";

type TaskPage = {
  items: WorkflowApiItem[];
  nextCursor: string | null;
};

const sections: Array<{
  key: WorkflowTaskBucket;
  label: string;
  empty: string;
}> = [
  { key: "pending", label: "待我处理", empty: "目前没有等待你确认的事项。" },
  { key: "active", label: "协作中", empty: "目前没有正在进行的协作。" },
  { key: "completed", label: "已结束", empty: "完成、取消和未采纳记录会保留在这里。" },
];

const typeMarks = {
  market: "物",
  errand: "跑",
  skills: "技",
  buddy: "搭",
  lost: "护",
} as const;

function actionVariant(action: WorkflowActionPresentation) {
  if (action.tone === "danger") return "destructive" as const;
  if (action.tone === "secondary") return "outline" as const;
  return "default" as const;
}

function eventTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function agreementFields(view: WorkflowTaskViewModel) {
  const fields: Array<{ label: string; value: string }> = [];
  const data = view.raw.post.featureData;
  function add(label: string, value: unknown, date = false) {
    if (typeof value !== "string" || !value.trim()) return;
    fields.push({ label, value: date && !Number.isNaN(Date.parse(value)) ? eventTime(value) : value });
  }
  add("期望时间", view.raw.details.preferredTime);
  if (view.raw.entityType === "skills") {
    add("服务方式", data.serviceMode);
    add("可预约时间", data.availableTime);
  } else {
    add("截止时间", data.deadline, true);
    if (view.raw.entityType === "buddy") {
      add("开始时间", data.startsAt || data.time, true);
      add("结束时间", data.endsAt, true);
    }
    add("有效期", data.expiresAt, true);
    add("地点", view.collaboration.place);
  }
  return fields;
}

export function ServerTaskCenterClient() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const backHref = sanitizeInternalHref(searchParams.get("from")) ?? "/me";
  const initialWorkflowId = searchParams.get("workflow");
  const [active, setActive] = useState<WorkflowTaskBucket>("pending");
  const [resolvedInitialBucket, setResolvedInitialBucket] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(initialWorkflowId);
  const [notice, setNotice] = useState("");
  const [confirmAction, setConfirmAction] = useState<{
    item: WorkflowApiItem;
    action: WorkflowActionPresentation;
  } | null>(null);
  const [reasonAction, setReasonAction] = useState<{
    item: WorkflowApiItem;
    action: WorkflowActionPresentation;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [reviewTask, setReviewTask] = useState<WorkflowApiItem | null>(null);
  const [rating, setRating] = useState(5);

  function clearPrivateActions() {
    setConfirmAction(null);
    setReasonAction(null);
    setReason("");
    setReviewTask(null);
    setNotice("");
  }

  const tasks = useInfiniteQuery({
    queryKey: ["workflow-tasks", "pages"],
    queryFn: ({ pageParam, signal }) => requestPrivateTaskData(
      () => apiRequest<TaskPage>(
        `/api/me/tasks?limit=50${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
        { signal },
      ),
      async () => {
        queryClient.setQueryData(["workflow-tasks", "pages"], { pages: [], pageParams: [] });
        clearPrivateActions();
        setDetailId(null);
        await queryClient.cancelQueries({ queryKey: ["workflow"] });
        queryClient.setQueriesData({ queryKey: ["workflow"] }, null);
      },
    ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor ?? undefined,
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["workflow", detailId],
    queryFn: ({ signal }) => requestPrivateTaskData(
      () => apiRequest<WorkflowApiDetail>(`/api/workflows/${detailId}`, { signal }),
      async () => {
        const cancellation = queryClient.cancelQueries({ queryKey: ["workflow-tasks"] });
        queryClient.setQueryData(["workflow", detailId], null);
        queryClient.setQueryData(["workflow-tasks", "pages"], { pages: [], pageParams: [] });
        clearPrivateActions();
        await cancellation;
      },
    ),
    enabled: Boolean(detailId),
    staleTime: 0,
    retry: false,
  });
  const views = useMemo(
    () => mergeWorkflowTaskPages(tasks.data?.pages).map(createWorkflowTaskViewModel),
    [tasks.data?.pages],
  );
  const hasTaskSnapshot = Boolean(tasks.data?.pages.length);

  useEffect(() => {
    if (resolvedInitialBucket) return;
    if (initialWorkflowId) {
      if (detail.data?.id !== initialWorkflowId) return;
      setActive(createWorkflowTaskViewModel(detail.data).bucket);
      setResolvedInitialBucket(true);
      return;
    }
    if (!tasks.data) return;
    setResolvedInitialBucket(true);
    const first = sections.find((section) =>
      views.some((view) => view.bucket === section.key),
    );
    if (first) setActive(first.key);
  }, [detail.data, initialWorkflowId, resolvedInitialBucket, tasks.data, views]);

  const workflowAction = useMutation({
    mutationFn: ({
      item,
      action,
      reason: actionReason,
    }: {
      item: WorkflowApiItem;
      action: WorkflowActionPresentation;
      reason?: string;
    }) =>
      apiRequest(`/api/workflows/${item.id}/actions`, {
        method: "POST",
        body: JSON.stringify({
          action: action.action,
          reason: actionReason,
          idempotencyKey: `workflow-action:${item.id}:${action.action}:${crypto.randomUUID()}`,
        }),
      }),
    onSuccess: async (_, variables) => {
      setNotice(`${variables.action.label}已同步给双方。`);
      setConfirmAction(null);
      setReasonAction(null);
      setReason("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workflow-tasks"] }),
        queryClient.invalidateQueries({ queryKey: ["workflow", variables.item.id] }),
        queryClient.invalidateQueries({ queryKey: ["post", variables.item.post.id] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        queryClient.invalidateQueries({ queryKey: ["unread-summary"] }),
      ]);
    },
    onError: (error) =>
      setNotice(error instanceof ApiClientError ? error.message : "操作失败，请稍后重试。"),
  });

  const submitReview = useMutation({
    mutationFn: () =>
      apiRequest(`/api/workflows/${reviewTask?.id}/reviews`, {
        method: "POST",
        body: JSON.stringify({ rating }),
      }),
    onSuccess: () => {
      setReviewTask(null);
      setRating(5);
      setNotice("评价已提交，会用于对应协作徽章的信誉条件。");
      void queryClient.invalidateQueries({ queryKey: ["workflow-tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["workflow"] });
    },
    onError: (error) =>
      setNotice(error instanceof ApiClientError ? error.message : "评价失败，请稍后重试。"),
  });

  function requestAction(item: WorkflowApiItem, action: WorkflowActionPresentation) {
    if (action.requiresReason) {
      setReason("");
      setReasonAction({ item, action });
      return;
    }
    setConfirmAction({ item, action });
  }

  const selectedView = detail.data
    ? createWorkflowTaskViewModel(detail.data)
    : null;
  const agreement = selectedView ? agreementFields(selectedView) : [];
  const visible = views.filter((view) => view.bucket === active);
  const currentSection = sections.find((section) => section.key === active) ?? sections[0];

  return (
    <section aria-labelledby="task-center-heading" className="mx-auto min-h-dvh w-full max-w-[620px] px-4 pb-28 pt-3">
      <header className="flex items-center gap-3">
        <Button asChild variant="ghost" size="icon" className="size-11 rounded-full">
          <Link href={backHref} aria-label="返回我的页面">
            <ArrowLeft className="size-5" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 id="task-center-heading" className="text-[22px] font-black">任务中心</h1>
          <p className="text-sm text-muted-foreground">处理交易、接单、预约和双方确认</p>
        </div>
        <Button asChild variant="ghost" size="icon" className="size-11 rounded-full">
          <Link href="/circles?tab=features" aria-label="去功能圈">
            <Search className="size-5" />
          </Link>
        </Button>
      </header>

      <section className="mt-5 rounded-[20px] bg-primary/[0.06] px-4 py-4">
        <p className="font-bold">只收录已经建立双方关系的事项</p>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          发布内容在内容管理维护；这里负责预留、接单、预约、交接与确认。
        </p>
      </section>

      <nav className="mt-4 grid grid-cols-3 rounded-[15px] bg-secondary/55 p-1" aria-label="任务状态">
        {sections.map((section) => {
          const count = views.filter((view) => view.bucket === section.key).length;
          return (
            <button
              key={section.key}
              type="button"
              aria-pressed={active === section.key}
              className={cn(
                "press min-h-11 rounded-[12px] px-2 text-sm font-bold transition-colors",
                active === section.key
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground",
              )}
              onClick={() => setActive(section.key)}
            >
              {section.label}
              {count ? <span className="ml-1 text-xs tabular-nums">{count}</span> : null}
            </button>
          );
        })}
      </nav>

      {hasTaskSnapshot ? (
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-xs leading-5 text-muted-foreground">
            已加载 {views.length} 条协作{tasks.hasNextPage ? " · 还有更多" : " · 已全部加载"}，分组数字仅统计已加载记录
          </p>
          <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-3" disabled={tasks.isFetching} onClick={() => void tasks.refetch()}>
            {tasks.isRefetching ? "刷新中…" : "刷新协作"}
          </Button>
        </div>
      ) : null}

      {tasks.isRefetchError && hasTaskSnapshot ? (
        <div role="alert" className="mt-3 rounded-[13px] bg-destructive/8 p-3 text-sm">
          <p>刷新失败，已保留上次加载的协作，请刷新后确认最新状态。</p>
          <Button type="button" variant="outline" className="mt-2 min-h-11" disabled={tasks.isFetching} onClick={() => void tasks.refetch()}>重试刷新</Button>
        </div>
      ) : null}

      {notice ? (
        <p role="status" className="mt-3 rounded-[13px] bg-primary/10 p-3 text-sm text-primary">
          {notice}
        </p>
      ) : null}

      <section className="mt-4 grid gap-3" aria-live="polite">
        {tasks.isLoading ? (
          Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-44 animate-pulse rounded-[20px] bg-secondary/55" />
          ))
        ) : tasks.isError && !hasTaskSnapshot ? (
          <div role="alert" className="theme-card rounded-[20px] p-6 text-center">
            <p className="font-bold">任务暂时没有加载出来</p>
            <Button className="mt-3 min-h-11" variant="outline" disabled={tasks.isFetching} onClick={() => void tasks.refetch()}>
              重新加载
            </Button>
          </div>
        ) : visible.length ? (
          visible.map((view) => (
            <WorkflowCard
              key={view.raw.id}
              view={view}
              busy={workflowAction.isPending}
              onDetail={() => setDetailId(view.raw.id)}
              onAction={(action) => requestAction(view.raw, action)}
              onReview={() => setReviewTask(view.raw)}
            />
          ))
        ) : (
          <div className="theme-card rounded-[20px] p-7 text-center">
            <CheckCircle2 className="mx-auto size-9 text-muted-foreground" />
            <p className="mt-3 font-bold">{tasks.hasNextPage ? "已加载记录中暂无此类协作" : currentSection.empty}</p>
            <p className="mt-1 text-sm text-muted-foreground">{tasks.hasNextPage ? "继续加载后续记录，查看更早的协作。" : "去功能圈看看当前可以参与的校园事项。"}</p>
            <Button asChild variant="outline" className="mt-4 rounded-[12px]">
              <Link href="/circles?tab=features">浏览功能圈</Link>
            </Button>
          </div>
        )}
      </section>

      {hasTaskSnapshot && tasks.hasNextPage ? (
        <div className="mt-4 grid justify-items-center gap-2">
          {tasks.isFetchNextPageError ? <p role="alert" className="text-sm text-destructive">后续协作加载失败，已加载记录仍可查看。</p> : null}
          <Button type="button" variant="outline" className="min-h-11 rounded-[12px]" disabled={tasks.isFetching} onClick={() => void tasks.fetchNextPage()}>
            {tasks.isFetchingNextPage ? "加载中…" : tasks.isFetchNextPageError ? "重试加载更多" : "加载更多协作"}
          </Button>
        </div>
      ) : null}

      <MockSheet
        open={Boolean(detailId)}
        title={selectedView?.raw.post.title ?? "协作详情"}
        description={selectedView ? `${selectedView.typeLabel} · ${selectedView.statusLabel}` : "正在加载流程"}
        surface="solid"
        onClose={() => setDetailId(null)}
        footer={selectedView ? (
          <div className="grid gap-2">
            {selectedView.primaryAction ? (
              <Button type="button" className="press min-h-12 rounded-[16px]" disabled={workflowAction.isPending} onClick={() => requestAction(selectedView.raw, selectedView.primaryAction!)}>
                {selectedView.primaryAction.label}
              </Button>
            ) : selectedView.collaboration.conversationHref ? (
              <Button asChild className="press min-h-12 rounded-[16px]">
                <Link href={selectedView.collaboration.conversationHref}><MessageCircle className="size-4" />进入协作聊天</Link>
              </Button>
            ) : (
              <Button asChild variant="outline" className="press min-h-12 rounded-[16px]"><Link href={`/posts/${selectedView.raw.post.id}`}>查看原内容</Link></Button>
            )}
          </div>
        ) : undefined}
      >
        {detail.isError && !selectedView ? (
          <div role="alert" className="grid min-h-48 content-center justify-items-center gap-3 p-4 text-center">
            <p>协作详情暂时没有加载出来</p>
            <Button type="button" variant="outline" className="min-h-11" disabled={detail.isFetching} onClick={() => void detail.refetch()}>重试详情</Button>
          </div>
        ) : detail.isLoading || !selectedView ? (
          <div className="flex min-h-48 items-center justify-center">
            <LoaderCircle className="size-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="grid gap-5">
            {detail.isRefetchError ? (
              <div role="alert" className="rounded-[13px] bg-destructive/8 p-3 text-sm">
                <p>详情刷新失败，显示的是上次记录，请刷新后确认最新状态。</p>
                <Button type="button" variant="outline" className="mt-2 min-h-11" disabled={detail.isFetching} onClick={() => void detail.refetch()}>重试详情</Button>
              </div>
            ) : null}
            <section className="rounded-[20px] bg-primary/[0.06] p-4">
              <p className="text-xs font-bold text-primary">当前下一步</p>
              <p className="mt-1 text-sm leading-6">{selectedView.nextStep}</p>
              {selectedView.raw.counterpart ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  对方：{selectedView.raw.counterpart.nickname}
                </p>
              ) : null}
            </section>

            {agreement.length ? (
              <section className="rounded-[20px] border border-border/60 bg-card p-4">
                <h3 className="font-bold">约定</h3>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">以下为原帖或申请信息，具体安排请在协作聊天中确认。</p>
                <dl className="mt-3 grid grid-cols-2 gap-2.5">
                  {agreement.map(field => (
                    <div key={field.label} className="min-w-0 rounded-[16px] bg-secondary/60 p-3">
                      <dt className="text-xs text-muted-foreground">{field.label}</dt>
                      <dd className="num mt-1 break-words text-sm font-bold leading-6">{field.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {selectedView.raw.entityType === "skills" &&
            (selectedView.raw.details.preferredTime || selectedView.raw.details.note) ? (
              <section className="grid gap-2 rounded-[16px] border border-border/70 p-4">
                <h3 className="font-bold">预约信息</h3>
                {selectedView.raw.details.preferredTime ? (
                  <p className="text-sm"><span className="text-muted-foreground">期望时间：</span>{selectedView.raw.details.preferredTime}</p>
                ) : null}
                {selectedView.raw.details.note ? (
                  <p className="text-sm leading-6"><span className="text-muted-foreground">留言：</span>{selectedView.raw.details.note}</p>
                ) : null}
              </section>
            ) : null}

            <section className="rounded-[20px] border border-border/60 bg-card p-4">
              <h3 className="font-bold">协作阶段</h3>
              <div className="mt-4"><WorkflowProgress steps={selectedView.stages.map((label, index) => ({ label, state: index < selectedView.stageIndex ? "completed" : index === selectedView.stageIndex ? "current" : "upcoming" }))} /></div>
            </section>

            {detail.data?.events.length ? (
              <section>
                <h3 className="font-bold">操作记录</h3>
                <ol className="mt-3 grid gap-3 border-l border-border pl-4">
                  {detail.data.events.map((event) => (
                    <li key={event.id} className="relative text-sm">
                      <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-primary" />
                      <p className="font-semibold">{event.toStage === "completed" ? "协作已完成" : `进入${getWorkflowStageLabel(event.toStage as WorkflowStage)}`}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{eventTime(event.createdAt)}{event.reason ? ` · ${event.reason}` : ""}</p>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            <div className="grid gap-2">
              {selectedView.primaryAction && selectedView.collaboration.conversationHref ? (
                <Button asChild variant="outline" className="press min-h-11 rounded-[14px]">
                  <Link href={selectedView.collaboration.conversationHref}>
                    <MessageCircle className="size-4" />
                    进入协作聊天
                  </Link>
                </Button>
              ) : null}
              {selectedView.secondaryActions.map((action) => (
                <Button
                  key={action.action}
                  type="button"
                  variant={actionVariant(action)}
                  className="min-h-11 rounded-[12px]"
                  disabled={workflowAction.isPending}
                  onClick={() => requestAction(selectedView.raw, action)}
                >
                  {action.label}
                </Button>
              ))}
              {selectedView.primaryAction || selectedView.collaboration.conversationHref ? <Button asChild variant="ghost" className="min-h-11 rounded-[12px]">
                <Link href={`/posts/${selectedView.raw.post.id}`}>查看原内容</Link>
              </Button> : null}
            </div>
          </div>
        )}
      </MockSheet>

      <MockDialog
        open={Boolean(confirmAction)}
        variant="confirm"
        title={confirmAction?.action.label ?? "确认操作"}
        description={confirmAction?.action.description}
        onClose={() => setConfirmAction(null)}
        actions={confirmAction ? (
          <>
            <Button variant="outline" onClick={() => setConfirmAction(null)}>取消</Button>
            <Button
              disabled={workflowAction.isPending}
              onClick={() => workflowAction.mutate(confirmAction)}
            >
              确认
            </Button>
          </>
        ) : null}
      />

      <MockSheet
        open={Boolean(reasonAction)}
        title={reasonAction?.action.label ?? "说明原因"}
        description="原因会写入双方可见的协作记录。"
        surface="solid"
        onClose={() => setReasonAction(null)}
        footer={reasonAction ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setReasonAction(null)}>取消</Button>
            <Button
              variant="destructive"
              disabled={workflowAction.isPending || reason.trim().length < 2}
              onClick={() => workflowAction.mutate({ ...reasonAction, reason: reason.trim() })}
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

      <MockSheet
        open={Boolean(reviewTask)}
        title="评价这次协作"
        description="跑腿与技能协作完成后可提交一次星级评价；闲置流转只记录双方确认完成次数。"
        surface="solid"
        onClose={() => setReviewTask(null)}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setReviewTask(null)}>取消</Button>
            <Button disabled={submitReview.isPending} onClick={() => submitReview.mutate()}>提交评价</Button>
          </div>
        }
      >
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              aria-label={`${value} 星`}
              aria-pressed={rating === value}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-[11px]",
                rating >= value ? "bg-amber-400/15 text-amber-600" : "bg-secondary text-muted-foreground",
              )}
              onClick={() => setRating(value)}
            >
              <Star className={cn("size-5", rating >= value && "fill-current")} />
            </button>
          ))}
        </div>
      </MockSheet>
    </section>
  );
}

function WorkflowCard({
  view,
  busy,
  onDetail,
  onAction,
  onReview,
}: {
  view: WorkflowTaskViewModel;
  busy: boolean;
  onDetail: () => void;
  onAction: (action: WorkflowActionPresentation) => void;
  onReview: () => void;
}) {
  const item = view.raw;
  return (
    <article className="rounded-[20px] border border-border/60 bg-card p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-primary/10 font-black text-primary">
          {typeMarks[item.entityType]}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{view.roleLabel} · {view.typeLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{view.statusLabel}</span>
          </p>
          <h2 className="mt-1 line-clamp-2 font-bold leading-6">{item.post.title}</h2>
          {item.counterpart ? (
            <p className="mt-1 text-xs text-muted-foreground">对方：{item.counterpart.nickname}</p>
          ) : null}
        </div>
        {item.viewer.needsAction ? (
          <span className="shrink-0 rounded-[8px] bg-kapok/10 px-2 py-1 text-xs font-bold text-kapok">待处理</span>
        ) : null}
      </div>

      <div className="mt-4 rounded-[16px] bg-secondary/60 px-3.5 py-3">
        <p className="text-xs font-bold text-muted-foreground">下一步</p>
        <p className="mt-1 text-sm leading-6">{view.nextStep}</p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {view.collaboration.conversationHref ? (
          <Button asChild size="sm" className="min-h-11 rounded-[11px]">
            <Link href={view.collaboration.conversationHref}>
              <MessageCircle className="size-3.5" />
              进入聊天
            </Link>
          </Button>
        ) : view.primaryAction ? (
          <Button
            type="button"
            size="sm"
            className="min-h-11 rounded-[11px]"
            disabled={busy}
            onClick={() => onAction(view.primaryAction!)}
          >
            {view.primaryAction.label}
          </Button>
        ) : null}
        {view.reviewable ? (
          <Button type="button" size="sm" variant="outline" className="min-h-11 rounded-[11px]" onClick={onReview}>
            <Star className="size-3.5" />
            评价
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" className="ml-auto min-h-11 rounded-[11px]" onClick={onDetail}>
          <Clock3 className="size-3.5" />
          查看流程
        </Button>
      </div>
    </article>
  );
}
