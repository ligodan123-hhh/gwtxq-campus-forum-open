"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AdminTableSkeleton } from "@/components/admin-polish";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Clock3,
  LoaderCircle,
  MailWarning,
  RefreshCw,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";

import { AdminPageHeader, AdminEmptyState } from "@/components/admin-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest } from "@/lib/api-client";
import type {
  EmailDeliveryAdminItem,
  EmailDeliveryAdminViewModel,
  EmailDeliveryStatus,
} from "@/lib/email-delivery-admin";
import { cn } from "@/lib/utils";

const STATUS_LABELS: Record<EmailDeliveryStatus, string> = {
  requested: "已请求",
  accepted: "Provider 已接受",
  sent: "已发出",
  delivered: "已投递",
  delayed: "投递延迟",
  bounced: "已退信",
  failed: "发送失败",
  suppressed: "已抑制",
  complained: "投诉",
};

const STATUS_ORDER: EmailDeliveryStatus[] = [
  "requested",
  "accepted",
  "sent",
  "delivered",
  "delayed",
  "bounced",
  "failed",
  "suppressed",
  "complained",
];

const PURPOSE_LABELS: Record<string, string> = {
  account: "注册验证",
  campus_identity: "校园邮箱核验",
  password_reset: "密码重置",
  security: "安全通知",
  deletion: "账号注销",
  mfa: "后台 MFA",
};

const PROVIDER_LABELS: Record<string, string> = {
  tencent_ses: "腾讯 SES",
  resend: "Resend",
};

const PAGE_SIZE = 50;

function statusTone(status: EmailDeliveryStatus) {
  if (status === "delivered" || status === "sent" || status === "accepted") {
    return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  }
  if (status === "delayed" || status === "requested") {
    return "bg-amber-500/10 text-amber-700 dark:text-amber-300";
  }
  if (
    status === "bounced" ||
    status === "failed" ||
    status === "suppressed" ||
    status === "complained"
  ) {
    return "bg-destructive/10 text-destructive";
  }
  return "bg-secondary text-muted-foreground";
}

function timeText(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
}

function DeliveryRow({ item }: { item: EmailDeliveryAdminItem }) {
  const [open, setOpen] = useState(false);
  const hasTimeline = item.events.length > 0;
  const problematic =
    item.status === "bounced" ||
    item.status === "failed" ||
    item.status === "suppressed" ||
    item.status === "complained" ||
    item.status === "delayed";
  return (
    <article
      className={cn(
        "rounded-[14px] border bg-card px-4 py-3.5",
        problematic ? "border-amber-200/70 dark:border-amber-900/40" : "border-border/60",
      )}
    >
      <button
        type="button"
        className="flex w-full items-start gap-3 text-left"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span
          className={cn(
            "mt-0.5 grid size-9 shrink-0 place-items-center rounded-[11px]",
            problematic ? "bg-amber-500/10 text-amber-600" : "bg-primary/10 text-primary",
          )}
        >
          {problematic ? <MailWarning className="size-4.5" /> : <CheckCircle2 className="size-4.5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-all text-sm font-bold">{item.recipientMasked}</span>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
              {item.recipientDomain}
            </span>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
              {PURPOSE_LABELS[item.purpose] ?? item.purpose}
            </span>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
              {PROVIDER_LABELS[item.provider] ?? item.provider}
            </span>
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", statusTone(item.status))}>
              {STATUS_LABELS[item.status] ?? item.status}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock3 className="size-3" />
              {timeText(item.requestedAt)}
            </span>
            {item.failureReason ? (
              <span className="break-all text-amber-700 dark:text-amber-300">{item.failureReason}</span>
            ) : null}
          </span>
        </span>
        {hasTimeline ? (
          <ChevronDown
            className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          />
        ) : null}
      </button>
      {open ? (
        <div className="mt-3 grid gap-2 border-t border-border/55 pt-3 pl-12 text-xs">
          <p className="text-muted-foreground">
            匿名标识 <span className="font-mono">{item.anonymousRecipientId}</span>
            {item.providerMessageId ? (
              <>
                {" · "}Provider 消息 ID{" "}
                <span className="break-all font-mono">{item.providerMessageId}</span>
              </>
            ) : null}
          </p>
          {hasTimeline ? (
            <ol className="grid gap-1.5">
              {item.events.map((event, index) => (
                <li
                  key={`${event.eventType}-${event.occurredAt}-${index}`}
                  className="flex flex-wrap items-center gap-2"
                >
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", statusTone(event.eventType))}>
                    {STATUS_LABELS[event.eventType] ?? event.eventType}
                  </span>
                  <span className="text-muted-foreground">{timeText(event.occurredAt)}</span>
                  {event.reason ? <span className="break-all text-muted-foreground">{event.reason}</span> : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground">暂无 Provider 回执事件；若已配置 Webhook，状态更新后会显示完整时间线。</p>
          )}
        </div>
      ) : null}
    </article>
  );
}

export function ServerAdminEmailDeliveriesClient() {
  const [domainInput, setDomainInput] = useState("");
  const [filters, setFilters] = useState<{
    domain: string;
    status: EmailDeliveryStatus | "all";
    purpose: string;
  }>({ domain: "", status: "all", purpose: "all" });
  const [page, setPage] = useState(1);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("pageSize", String(PAGE_SIZE));
    if (filters.domain) params.set("domain", filters.domain);
    if (filters.status !== "all") params.set("status", filters.status);
    if (filters.purpose !== "all") params.set("purpose", filters.purpose);
    return params.toString();
  }, [page, filters]);

  const query = useQuery({
    queryKey: ["admin", "email-deliveries-full", queryString],
    queryFn: () =>
      apiRequest<EmailDeliveryAdminViewModel>(`/api/admin/email-deliveries?${queryString}`),
    placeholderData: keepPreviousData,
    retry: 1,
  });

  const total = query.data?.page.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const counts24h = query.data?.counts24h ?? {};

  function applySearch() {
    setPage(1);
    setFilters((current) => ({ ...current, domain: domainInput.trim().toLowerCase() }));
  }

  function resetFilters() {
    setDomainInput("");
    setPage(1);
    setFilters({ domain: "", status: "all", purpose: "all" });
  }

  return (
    <main className="min-w-0 px-4 pb-16 pt-5 sm:px-6 lg:px-8 lg:pt-7">
      <div className="mx-auto max-w-[1080px]">
        <AdminPageHeader
          eyebrow="可观测与送达"
          title="邮件投递查询"
          description="按收件域名、投递状态与邮件用途检索验证码和安全通知；只展示脱敏收件人与 Provider 回执，不保存验证码明文。"
          actions={
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <RefreshCw className={cn("size-4", query.isFetching && "animate-spin")} />
              刷新
            </Button>
          }
        />

        {query.data && !query.data.webhookConfigured ? (
          <p className="mt-4 flex items-start gap-2 rounded-[14px] bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            邮件发送仍可用，但回执 Webhook 尚未完成绑定；此时只能确认 Provider 已接受请求，最终投递结果以 Provider 回执为准。
          </p>
        ) : null}

        <section className="mt-5 rounded-[16px] border border-border/70 bg-card p-4">
          <p className="text-xs font-bold text-muted-foreground">近 24 小时状态分布</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {STATUS_ORDER.filter((status) => typeof counts24h[status] === "number").map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => {
                  setPage(1);
                  setFilters((current) => ({
                    ...current,
                    status: current.status === status ? "all" : status,
                  }));
                }}
                className={cn(
                  "rounded-full px-3 py-1.5 text-[12px] font-bold transition",
                  filters.status === status ? statusTone(status) : "bg-secondary text-muted-foreground hover:bg-slate-200",
                )}
              >
                {STATUS_LABELS[status]} {counts24h[status] ?? 0}
              </button>
            ))}
            {Object.keys(counts24h).length === 0 ? (
              <span className="text-xs text-muted-foreground">近 24 小时暂无投递。</span>
            ) : null}
          </div>
        </section>

        <form
          className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_170px_160px_auto_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            applySearch();
          }}
        >
          <Input
            value={domainInput}
            placeholder="收件域名，如 qq.com / foxmail.com"
            aria-label="按收件域名筛选"
            className="min-h-11"
            onChange={(event) => setDomainInput(event.target.value)}
          />
          <select
            aria-label="按投递状态筛选"
            className="min-h-11 rounded-[11px] border border-input bg-background px-3 text-sm"
            value={filters.status}
            onChange={(event) => {
              setPage(1);
              setFilters((current) => ({
                ...current,
                status: event.target.value as EmailDeliveryStatus | "all",
              }));
            }}
          >
            <option value="all">全部状态</option>
            {STATUS_ORDER.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
          <select
            aria-label="按邮件用途筛选"
            className="min-h-11 rounded-[11px] border border-input bg-background px-3 text-sm"
            value={filters.purpose}
            onChange={(event) => {
              setPage(1);
              setFilters((current) => ({ ...current, purpose: event.target.value }));
            }}
          >
            <option value="all">全部用途</option>
            {Object.entries(PURPOSE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <Button type="submit" className="min-h-11">
            <Search className="size-4" />
            筛选
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={resetFilters}>
            重置
          </Button>
        </form>

        <section className="mt-5 grid gap-2.5">
          {query.isLoading ? (
            <AdminTableSkeleton rows={6} columns={4} />
          ) : query.isError ? (
            <div className="rounded-[16px] border border-destructive/30 bg-destructive/5 p-8 text-center">
              <p className="text-sm text-destructive">邮件投递记录加载失败。</p>
              <Button type="button" variant="outline" className="mt-3" onClick={() => void query.refetch()}>
                重试
              </Button>
            </div>
          ) : query.data && query.data.items.length ? (
            query.data.items.map((item) => <DeliveryRow key={item.id} item={item} />)
          ) : (
            <AdminEmptyState
              title="当前筛选下没有投递记录"
              description="新发送的验证码、密码重置和安全通知会在发送后显示在这里。"
              action={
                <Button type="button" variant="outline" onClick={resetFilters}>
                  清除筛选
                </Button>
              }
            />
          )}
        </section>

        {total > 0 ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border/60 bg-card px-4 py-3 text-sm">
            <p className="text-muted-foreground">
              共 <strong className="text-foreground">{total}</strong> 条 · 第 {page} / {totalPages} 页
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10"
                disabled={page <= 1 || query.isFetching}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                <ChevronLeft className="size-4" />
                上一页
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10"
                disabled={page >= totalPages || query.isFetching}
                onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
              >
                下一页
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
