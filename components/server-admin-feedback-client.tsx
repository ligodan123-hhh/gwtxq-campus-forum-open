"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  Search,
} from "lucide-react";

import { AdminPageHeader } from "@/components/admin-shell";
import { adminToast, AdminTableEmpty, AdminTableSkeleton } from "@/components/admin-polish";
import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  feedbackCategoryLabels,
  feedbackPriorityLabels,
  feedbackStatusLabels,
  type FeedbackCategory,
  type FeedbackDetailViewModel,
  type FeedbackListItemViewModel,
  type FeedbackPriority,
  type FeedbackStatus,
} from "@/lib/feedback";
import { cn } from "@/lib/utils";

const listKey = ["admin", "feedback"] as const;
const PAGE_SIZE = 25;

type ListResponse = {
  items: FeedbackListItemViewModel[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<FeedbackStatus, number>;
};

export function ServerAdminFeedbackClient() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const initialFeedbackId = searchParams.get("feedback");
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FeedbackCategory | "all">("all");
  const [status, setStatus] = useState<FeedbackStatus | "all">("all");
  const [priority, setPriority] = useState<FeedbackPriority | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(initialFeedbackId);
  const [note, setNote] = useState("");
  const [reply, setReply] = useState("");
  const [actionError, setActionError] = useState("");

  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("pageSize", String(PAGE_SIZE));
  if (query.trim()) params.set("q", query.trim());
  if (category !== "all") params.set("category", category);
  if (status !== "all") params.set("status", status);
  if (priority !== "all") params.set("priority", priority);

  const list = useQuery({
    queryKey: [...listKey, params.toString()],
    queryFn: () =>
      apiRequest<ListResponse>(`/api/admin/feedback?${params.toString()}`),
  });

  const detail = useQuery({
    queryKey: [...listKey, "detail", selectedId],
    queryFn: () =>
      apiRequest<{ item: FeedbackDetailViewModel | null }>(
        `/api/admin/feedback/${selectedId}`,
      ),
    enabled: Boolean(selectedId),
  });

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest<{ item: FeedbackDetailViewModel }>(
        `/api/admin/feedback/${selectedId}`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    onSuccess: (result) => {
      queryClient.setQueryData([...listKey, "detail", selectedId], {
        item: result.item,
      });
      void queryClient.invalidateQueries({ queryKey: listKey });
      adminToast("反馈处理结果已保存。");
      setNote("");
      setReply("");
      setActionError("");
    },
    onError: (cause) =>
      setActionError(
        cause instanceof ApiClientError ? cause.message : "操作失败，请重试。",
      ),
  });

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const selected = detail.data?.item ?? null;

  function act(body: Record<string, unknown>) {
    mutation.mutate({ ...body, idempotencyKey: crypto.randomUUID() });
  }

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 py-5 sm:px-6 lg:px-8">
      <AdminPageHeader
        eyebrow="社区运营"
        title="用户反馈"
        description="独立于举报系统的产品反馈：问题、体验、建议与内容意见。列表分页加载，处理过程全程留痕。"
      />

      <section className="mt-5 grid gap-3 sm:grid-cols-3">
        {(["open", "in_progress", "resolved"] as FeedbackStatus[]).map((key) => (
          <div key={key} className="rounded-[16px] border border-border/70 bg-card p-4">
            <p className="text-xs text-muted-foreground">{feedbackStatusLabels[key]}</p>
            <p className="mt-1 text-2xl font-black">{list.data?.counts[key] ?? 0}</p>
          </div>
        ))}
      </section>

      <section className="mt-5 rounded-[18px] border border-border/70 bg-card p-4">
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              placeholder="搜索正文或页面路径"
              className="pl-9"
              onChange={(event) => {
                setPage(1);
                setQuery(event.target.value);
              }}
            />
          </label>
          <select
            className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm"
            value={category}
            onChange={(event) => {
              setPage(1);
              setCategory(event.target.value as FeedbackCategory | "all");
            }}
          >
            <option value="all">全部分类</option>
            {Object.entries(feedbackCategoryLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select
            className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm"
            value={status}
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value as FeedbackStatus | "all");
            }}
          >
            <option value="all">全部状态</option>
            {Object.entries(feedbackStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select
            className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm"
            value={priority}
            onChange={(event) => {
              setPage(1);
              setPriority(event.target.value as FeedbackPriority | "all");
            }}
          >
            <option value="all">全部优先级</option>
            {Object.entries(feedbackPriorityLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
      </section>

      <section className="mt-4 overflow-hidden rounded-[18px] border border-border/70 bg-card">
        {list.isLoading ? (
          <AdminTableSkeleton rows={5} columns={3} />
        ) : items.length ? (
          <div className="divide-y divide-border/60">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  setNote("");
                  setReply("");
                  setActionError("");
                }}
                className="grid w-full gap-2 p-4 text-left hover:bg-secondary/30 sm:grid-cols-[auto_1fr_auto] sm:items-center sm:gap-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                    item.status === "resolved"
                      ? "bg-emerald-500/10 text-emerald-700"
                      : item.status === "in_progress"
                        ? "bg-sky-500/10 text-sky-700"
                        : "bg-amber-500/10 text-amber-700",
                  )}>
                    {feedbackStatusLabels[item.status]}
                  </span>
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px]">
                    {feedbackCategoryLabels[item.category]}
                  </span>
                  {item.priority === "high" ? (
                    <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-bold text-red-600">高优先级</span>
                  ) : null}
                </div>
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-semibold">{item.body}</p>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">
                    {item.reporter ? `${item.reporter.displayName} · @${item.reporter.handle}` : "未知用户"}
                    {item.path ? ` · ${item.path}` : ""} · {new Date(item.createdAt).toLocaleString("zh-CN")}
                  </p>
                </div>
                <MessageSquareText className="hidden size-4 text-muted-foreground sm:block" />
              </button>
            ))}
          </div>
        ) : (
          <AdminTableEmpty title="暂无反馈" description="当前筛选条件下没有用户反馈记录。" />
        )}
      </section>

      <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
        <p>共 {total} 条 · 第 {page}/{totalPages} 页</p>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            <ChevronLeft className="size-4" />上一页
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            下一页<ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      <MockSheet
        open={Boolean(selectedId)}
        title="反馈详情与处理"
        description="内部备注仅后台可见；用户回复会展示给提交者。所有动作写入审计。"
        surface="solid"
        onClose={() => !mutation.isPending && setSelectedId(null)}
      >
        {!selected ? (
          <p className="py-8 text-center text-sm text-muted-foreground">正在加载…</p>
        ) : (
          <div className="grid gap-4">
            <div className="rounded-[14px] bg-secondary/40 p-3">
              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="rounded-full bg-card px-2 py-0.5 font-bold">{feedbackCategoryLabels[selected.category]}</span>
                <span className="rounded-full bg-card px-2 py-0.5">{feedbackStatusLabels[selected.status]}</span>
                <span className="rounded-full bg-card px-2 py-0.5">优先级：{feedbackPriorityLabels[selected.priority]}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{selected.body}</p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {selected.reporter ? `${selected.reporter.displayName} · @${selected.reporter.handle}` : "未知用户"}
                {selected.path ? ` · 页面 ${selected.path}` : ""}
                {selected.release ? ` · 版本 ${selected.release}` : ""}
                {selected.hasMedia ? " · 含截图" : ""}
              </p>
              {Object.keys(selected.context).length ? (
                <p className="mt-1 break-all text-[11px] text-muted-foreground">
                  {Object.entries(selected.context).map(([k, v]) => `${k}: ${v}`).join(" · ")}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              {(["open", "in_progress", "resolved"] as FeedbackStatus[]).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={selected.status === value ? "default" : "outline"}
                  disabled={mutation.isPending || selected.status === value}
                  onClick={() => act({ action: "status", status: value })}
                >
                  {feedbackStatusLabels[value]}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {(["low", "normal", "high"] as FeedbackPriority[]).map((value) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={selected.priority === value ? "default" : "outline"}
                  disabled={mutation.isPending || selected.priority === value}
                  onClick={() => act({ action: "priority", priority: value })}
                >
                  {feedbackPriorityLabels[value]}优先级
                </Button>
              ))}
            </div>

            <div className="grid gap-1.5">
              <p className="text-sm font-semibold">给用户的回复（用户可见）</p>
              <Textarea value={reply} className="min-h-24" placeholder="说明处理结果或补充问题" onChange={(event) => setReply(event.target.value)} />
              <Button type="button" size="sm" disabled={mutation.isPending || reply.trim().length < 2} onClick={() => act({ action: "reply", reply: reply.trim() })}>
                发送用户可见回复
              </Button>
            </div>

            <div className="grid gap-1.5">
              <p className="text-sm font-semibold">内部备注（仅后台）</p>
              <Textarea value={note} className="min-h-20" placeholder="记录排查过程、负责人判断" onChange={(event) => setNote(event.target.value)} />
              <Button type="button" size="sm" variant="outline" disabled={mutation.isPending || note.trim().length < 2} onClick={() => act({ action: "note", note: note.trim() })}>
                添加内部备注
              </Button>
            </div>

            {actionError ? <p className="text-sm text-red-600">{actionError}</p> : null}

            <div className="grid gap-2">
              <p className="text-sm font-semibold">处理时间线</p>
              {selected.events.length ? (
                <ol className="grid gap-2">
                  {selected.events.map((event) => (
                    <li key={event.id} className="rounded-[12px] border border-border/60 p-3 text-[12.5px]">
                      <p className="font-bold">
                        {event.type === "create" ? "用户提交" : event.type === "note" ? "内部备注" : event.type === "reply" ? "用户回复" : event.type === "status" ? "状态变更" : event.type === "priority" ? "优先级变更" : "负责人变更"}
                        <span className="ml-2 font-normal text-muted-foreground">
                          {event.actorStaffName ?? "用户"} · {new Date(event.createdAt).toLocaleString("zh-CN")}
                        </span>
                      </p>
                      {event.body ? <p className="mt-1 whitespace-pre-wrap leading-6">{event.body}</p> : null}
                      {event.fromValue || event.toValue ? (
                        <p className="mt-1 text-muted-foreground">{event.fromValue ?? "—"} → {event.toValue ?? "未指派"}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-muted-foreground">暂无处理记录。</p>
              )}
            </div>
          </div>
        )}
      </MockSheet>
    </div>
  );
}
