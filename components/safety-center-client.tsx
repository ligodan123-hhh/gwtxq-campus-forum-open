"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileClock,
  Flag,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";

import { MockSheet } from "@/components/mock-sheet";
import { useDatabaseBackend } from "@/components/server-state-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { useMockStore } from "@/hooks/use-mock-store";
import type { MockReportRecord } from "@/lib/mock-store";
import {
  appealStatusLabels,
  moderationActionLabels,
  type AppealViewModel,
  type EffectiveRestrictionSummary,
  type ModerationActionViewModel,
} from "@/lib/moderation";
import {
  reportStatusLabels,
  reportTargetLabels,
  type ReportRecordViewModel,
} from "@/lib/reports";
import { cn, formatRelativeTime } from "@/lib/utils";

type SafetyTab = "status" | "reports" | "appeals";
type ModerationSummary = {
  effective: EffectiveRestrictionSummary;
  history: ModerationActionViewModel[];
};

const tabs: Array<{ id: SafetyTab; label: string }> = [
  { id: "status", label: "账号状态" },
  { id: "reports", label: "我的举报" },
  { id: "appeals", label: "我的申诉" },
];

const actionStatusLabels = {
  active: "生效中",
  revoked: "已撤销",
  expired: "已到期",
} as const;

export function SafetyCenterClient() {
  const databaseBackend = useDatabaseBackend();
  const searchParams = useSearchParams();
  const { state } = useMockStore();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<SafetyTab>("status");
  const [appealAction, setAppealAction] =
    useState<ModerationActionViewModel | null>(null);
  const [statement, setStatement] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const requested = searchParams.get("tab");
    if (
      requested === "status" ||
      requested === "reports" ||
      requested === "appeals"
    ) {
      setTab(requested);
    }
  }, [searchParams]);

  const moderation = useQuery({
    queryKey: ["me", "moderation"],
    queryFn: () => apiRequest<ModerationSummary>("/api/me/moderation"),
    enabled: databaseBackend,
  });
  const reports = useQuery({
    queryKey: ["me", "reports"],
    queryFn: () => apiRequest<ReportRecordViewModel[]>("/api/me/reports"),
    enabled: databaseBackend,
  });
  const appeals = useQuery({
    queryKey: ["me", "appeals"],
    queryFn: () => apiRequest<AppealViewModel[]>("/api/me/appeals"),
    enabled: databaseBackend,
  });
  const appealedActionIds = useMemo(
    () => new Set((appeals.data ?? []).map((item) => item.actionId)),
    [appeals.data],
  );
  const submitAppeal = useMutation({
    mutationFn: () =>
      apiRequest<AppealViewModel>("/api/appeals", {
        method: "POST",
        body: JSON.stringify({
          actionId: appealAction?.id,
          statement,
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: () => {
      setAppealAction(null);
      setStatement("");
      setNotice("申诉已提交，复核结果会通过系统通知同步给你。");
      void queryClient.invalidateQueries({ queryKey: ["me", "appeals"] });
      void queryClient.invalidateQueries({ queryKey: ["me", "moderation"] });
    },
    onError: (error) =>
      setNotice(
        error instanceof ApiClientError ? error.message : "申诉提交失败，请稍后重试。",
      ),
  });

  return (
    <>
      <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between border-b border-border/55 bg-background/94 px-1 backdrop-blur-md">
        <Button asChild variant="ghost" size="icon" aria-label="返回设置">
          <Link href="/settings">
            <ArrowLeft className="size-5" />
          </Link>
        </Button>
        <div className="text-center">
          <h1 className="text-[18px] font-bold">安全与反馈</h1>
          <p className="text-[11px] text-muted-foreground">举报记录、账号状态与申诉</p>
        </div>
        <span className="size-10" />
      </header>

      <div className="px-1 pb-28 pt-4">
        <section className="rounded-[20px] border border-primary/15 bg-primary/[0.055] p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary">
              <ShieldCheck className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-semibold">你的安全记录只对本人可见</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                举报是核查线索，平台处置是独立事实；已读或处理完成都不会删除历史记录。
              </p>
            </div>
          </div>
        </section>

        <nav className="mt-4 grid grid-cols-3 rounded-[15px] bg-secondary/60 p-1">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cn(
                "min-h-11 min-w-0 rounded-[11px] px-2 text-sm font-semibold",
                tab === item.id
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground",
              )}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {notice ? (
          <p role="status" className="mt-3 rounded-[13px] bg-primary/10 p-3 text-sm text-primary">
            {notice}
          </p>
        ) : null}

        {!databaseBackend && tab === "reports" ? (
          <MockReportsPanel reports={state.reportRecords} />
        ) : !databaseBackend ? (
          <section className="mt-4 rounded-[20px] border border-border bg-card p-6 text-center">
            <FileClock className="mx-auto size-8 text-muted-foreground" />
            <h2 className="mt-3 font-semibold">暂时没有可查看的处理记录</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              如账号收到平台处置或申诉结果，会在这里展示。
            </p>
          </section>
        ) : tab === "status" ? (
          <StatusPanel
            query={moderation}
            appealedActionIds={appealedActionIds}
            onAppeal={setAppealAction}
          />
        ) : tab === "reports" ? (
          <ReportsPanel query={reports} />
        ) : (
          <AppealsPanel query={appeals} />
        )}
      </div>

      <MockSheet
        open={Boolean(appealAction)}
        title="提交处罚申诉"
        description="请说明事实和理由。每项处罚在 7 天内只能申诉一次。"
        onClose={() => {
          setAppealAction(null);
          setStatement("");
        }}
        footer={
          <Button
            type="button"
            className="h-12 w-full rounded-[14px]"
            disabled={submitAppeal.isPending || statement.trim().length < 20}
            onClick={() => submitAppeal.mutate()}
          >
            {submitAppeal.isPending ? "正在提交..." : "提交申诉"}
          </Button>
        }
      >
        <div className="grid gap-3">
          {appealAction ? (
            <div className="rounded-[16px] bg-secondary/45 p-3 text-sm">
              <p className="font-semibold">
                {moderationActionLabels[appealAction.actionType]}
              </p>
              <p className="mt-1 leading-6 text-muted-foreground">
                {appealAction.userMessage}
              </p>
            </div>
          ) : null}
          <label className="grid gap-2 text-sm font-semibold">
            申诉说明
            <Textarea
              value={statement}
              maxLength={1000}
              className="min-h-36 rounded-[15px]"
              placeholder="请用 20–1000 字说明需要复核的事实、背景或判断依据"
              onChange={(event) => setStatement(event.target.value)}
            />
          </label>
          <p className="text-right text-xs text-muted-foreground">
            {statement.trim().length}/1000
          </p>
        </div>
      </MockSheet>
    </>
  );
}

function MockReportsPanel({ reports }: { reports: MockReportRecord[] }) {
  return (
    <section className="mt-4 divide-y divide-border/60 overflow-hidden rounded-[20px] border border-border bg-card">
      {reports.length ? (
        reports.map((report) => (
          <article key={report.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{report.targetTitle}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  提交于 {report.createdAt}
                </p>
              </div>
              <Badge variant="secondary">{report.status}</Badge>
            </div>
            <p className="mt-3 text-sm font-medium">{report.reason}</p>
            {report.detail ? (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                {report.detail}
              </p>
            ) : null}
            <p className="mt-3 text-xs leading-5 text-muted-foreground">
              {report.handlingNote ??
                "平台会根据社区规范核查并反馈处理结果。"}
            </p>
          </article>
        ))
      ) : (
        <div className="p-8 text-center">
          <Flag className="mx-auto size-7 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">暂无举报记录</p>
        </div>
      )}
    </section>
  );
}

function QueryState({ error }: { error: boolean }) {
  return error ? (
    <div className="rounded-[20px] border border-border bg-card p-6 text-center text-sm text-muted-foreground">
      暂时无法读取记录，请稍后重试。
    </div>
  ) : (
    <div className="flex min-h-36 items-center justify-center">
      <LoaderCircle className="size-6 animate-spin text-primary" />
    </div>
  );
}

function StatusPanel({
  query,
  appealedActionIds,
  onAppeal,
}: {
  query: ReturnType<typeof useQuery<ModerationSummary>>;
  appealedActionIds: Set<string>;
  onAppeal: (action: ModerationActionViewModel) => void;
}) {
  if (query.isLoading || query.isError) return <QueryState error={query.isError} />;
  const active = query.data?.effective.actions ?? [];
  const history = query.data?.history ?? [];
  return (
    <section className="mt-4 grid gap-4">
      <div className="rounded-[20px] border border-border bg-card p-4">
        <div className="flex items-center gap-3">
          {active.length ? (
            <AlertTriangle className="size-5 text-amber-600" />
          ) : (
            <CheckCircle2 className="size-5 text-primary" />
          )}
          <div>
            <h2 className="font-semibold">
              {active.length ? `当前有 ${active.length} 项限制` : "账号功能正常"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {active.length ? "限制原因和到期时间会显示在下方。" : "当前没有生效中的平台处罚。"}
            </p>
          </div>
        </div>
      </div>
      <div>
        <h2 className="px-1 text-sm font-semibold text-muted-foreground">处罚与调整记录</h2>
        <div className="mt-2 divide-y divide-border/60 overflow-hidden rounded-[20px] border border-border bg-card">
          {history.length ? (
            history.map((action) => (
              <article key={action.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{moderationActionLabels[action.actionType]}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatRelativeTime(action.createdAt)}
                      {action.expiresAt ? ` · 到期 ${new Date(action.expiresAt).toLocaleString("zh-CN")}` : ""}
                    </p>
                  </div>
                  <Badge variant={action.status === "active" ? "destructive" : "secondary"}>
                    {actionStatusLabels[action.status]}
                  </Badge>
                </div>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">{action.userMessage}</p>
                {action.appealEligible && !appealedActionIds.has(action.id) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-3 rounded-full"
                    onClick={() => onAppeal(action)}
                  >
                    提交申诉
                  </Button>
                ) : appealedActionIds.has(action.id) ? (
                  <p className="mt-3 text-xs font-medium text-primary">该处罚已提交申诉</p>
                ) : null}
              </article>
            ))
          ) : (
            <p className="p-6 text-center text-sm text-muted-foreground">暂无处罚记录</p>
          )}
        </div>
      </div>
    </section>
  );
}

function ReportsPanel({ query }: { query: ReturnType<typeof useQuery<ReportRecordViewModel[]>> }) {
  if (query.isLoading || query.isError) return <QueryState error={query.isError} />;
  return (
    <section className="mt-4 divide-y divide-border/60 overflow-hidden rounded-[20px] border border-border bg-card">
      {query.data?.length ? (
        query.data.map((report) => (
          <article key={report.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{report.targetTitle}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {reportTargetLabels[report.targetType]} · {formatRelativeTime(report.createdAt)}
                </p>
              </div>
              <Badge variant="secondary">{reportStatusLabels[report.status]}</Badge>
            </div>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              {report.handlingNote || "平台已收到举报，核查结果会保留在这里。"}
            </p>
          </article>
        ))
      ) : (
        <div className="p-8 text-center">
          <Flag className="mx-auto size-7 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">暂无举报记录</p>
        </div>
      )}
    </section>
  );
}

function AppealsPanel({ query }: { query: ReturnType<typeof useQuery<AppealViewModel[]>> }) {
  if (query.isLoading || query.isError) return <QueryState error={query.isError} />;
  return (
    <section className="mt-4 divide-y divide-border/60 overflow-hidden rounded-[20px] border border-border bg-card">
      {query.data?.length ? (
        query.data.map((appeal) => (
          <article key={appeal.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{moderationActionLabels[appeal.action.actionType]}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatRelativeTime(appeal.submittedAt)}
                </p>
              </div>
              <Badge variant="secondary">{appealStatusLabels[appeal.status]}</Badge>
            </div>
            <p className="mt-3 text-sm leading-6">{appeal.statement}</p>
            {appeal.decisionNote ? (
              <p className="mt-3 rounded-[14px] bg-secondary/45 p-3 text-sm leading-6 text-muted-foreground">
                复核结果：{appeal.decisionNote}
              </p>
            ) : null}
          </article>
        ))
      ) : (
        <p className="p-8 text-center text-sm text-muted-foreground">暂无申诉记录</p>
      )}
    </section>
  );
}
