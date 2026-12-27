"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  CircleDot,
  FileClock,
  LoaderCircle,
  MessageCircle,
  MessageSquareText,
  RefreshCw,
  Search,
  ShieldAlert,
  UserPlus,
  Users,
} from "lucide-react";

import { AdminPageHeader } from "@/components/admin-shell";
import { AdminWorkQueue } from "@/components/admin-work-queue";
import { AdminListPagination } from "@/components/admin-list-pagination";
import { AdminOperationalSnapshotView } from "@/components/admin-operational-snapshot";
import { AdminOverviewTrend } from "@/components/server-admin-overview-extra";
import { CampusNowPanel, MissionsPanel } from "@/components/server-admin-overview-ops";
import { adminToast, AdminPill, AdminTableEmpty, AdminTableSkeleton } from "@/components/admin-polish";
import { AdminModerationReviewContext } from "@/components/admin-moderation-review-context";
import { MockDialog } from "@/components/mock-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CampusDateTimeField } from "@/components/ui/campus-date-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { readAdminCaseView, updateAdminCaseQuery, type AdminCaseView } from "@/lib/admin-case-view";
import {
  ADMIN_LIST_UI_PAGE_SIZE,
  flattenAdminListPages,
  type AdminListPage,
} from "@/lib/admin-pagination";
import type { AdminSection } from "@/lib/management";
import {
  appealStatusLabels,
  moderationActionLabels,
  moderationCaseStatusLabels,
  moderationReasonLabels,
  MODERATION_REASON_CODES,
  type AppealViewModel,
  type ModerationActionType,
  type ModerationActionViewModel,
  type ModerationCaseViewModel,
  type ModerationReasonCode,
  type ModerationTargetType,
} from "@/lib/moderation";
import type { ReportRecordViewModel } from "@/lib/reports";
import type { ModerationReviewContextViewModel } from "@/lib/moderation-review-context";
import { shanghaiLocalInputToIso } from "@/lib/campus-time";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { SystemHealthViewModel } from "@/lib/system-health";

type GovernanceSection = Extract<
  AdminSection,
  "overview" | "cases" | "appeals" | "audit"
>;
type AdminRole = "reviewer" | "admin";
type Overview = {
  range: { days: number; from: string; to: string };
  product: {
    liveUsers: number;
    totalUsers: number;
    todayNewUsers: number;
    weekNewUsers: number;
    publicPublishedPosts: number;
    totalPosts: number;
    todayPublicPosts: number;
    todayPosts: number;
    publicComments: number;
    totalComments: number;
    todayPublicComments: number;
    todayComments: number;
    userCreatedCircles: number;
    totalCircles: number;
  };
  audience: {
    newUsers: number;
    dailyActiveUsers: number;
    weeklyActiveUsers: number;
  };
  activity: {
    newPublicPosts: number;
    newPosts: number;
    newPublicComments: number;
    newComments: number;
    newConversations: number;
    activeUserCreatedCircles: number;
    activeCircles: number;
  };
  trust: {
    verificationApplications: number;
    pendingVerifications: number;
    reportsCreated: number;
    openCases: number;
    openAppeals: number;
    activeRestrictions: number;
    averageReportHandlingHours: number | null;
  };
  growth: {
    badgesAwarded: number;
    badgeUpgrades: number;
  };
  contentTrend?: Array<{
    date: string;
    newUsers: number;
    newPosts: number;
    newComments: number;
    newLikes: number;
  }>;
  postTypeDistribution?: Array<{ type: string; count: number }>;
  // C2 additive analytics (all bucketed by Asia/Shanghai natural days).
  trends?: Array<{
    date: string;
    newUsers: number;
    newPosts: number;
    newComments: number;
    newLikes: number;
    dau: number;
    reportsCreated: number;
    casesResolved: number;
  }>;
  retention?: {
    cohorts: Array<{
      date: string;
      size: number;
      d1Rate: number | null;
      d7Rate: number | null;
    }>;
  };
  moderationSla?: {
    slaHours: number;
    avgHours: number | null;
    p50Hours: number | null;
    p90Hours: number | null;
    breachedCount: number;
    resolvedCount: number;
  };
  contentStructure?: {
    byType: Array<{ type: string; count: number }>;
    byCircleCategory: Array<{ category: string; count: number }>;
    withMediaCount: number;
    totalCount: number;
    withMediaRatio: number | null;
  };
};
type CaseDetail = {
  item: ModerationCaseViewModel;
  reports: Array<ReportRecordViewModel & { reporter: { id: string; nickname: string } }>;
  currentTarget: {
    available: boolean;
    title: string;
    snapshot: Record<string, unknown> | null;
  };
  reviewContext: ModerationReviewContextViewModel | null;
  actions: Array<ModerationActionViewModel & { createdByName: string }>;
  audit: Array<{
    id: string;
    eventType: string;
    note: string;
    actorName: string;
    createdAt: string;
  }>;
};

const snapshotFieldLabels: Record<string, string> = {
  authorName: "作者",
  circleName: "所属圈子",
  type: "内容类型",
  auditStatus: "审核状态",
  moderationVisibility: "展示状态",
  riskLevel: "风险等级",
  status: "当前状态",
  stage: "协作阶段",
  kind: "消息类型",
  createdAt: "创建时间",
  deletedAt: "删除时间",
};

function snapshotValue(value: unknown) {
  if (Array.isArray(value)) return value.map(String).join("、") || "无";
  if (value === null || value === undefined || value === "") return "无";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (typeof value === "object") return JSON.stringify(value);
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const time = new Date(text);
    if (!Number.isNaN(time.getTime())) return time.toLocaleString("zh-CN");
  }
  return text;
}

function SnapshotEvidence({ snapshot }: { snapshot: Record<string, unknown> }) {
  const excerpt = snapshot.excerpt ? String(snapshot.excerpt) : "";
  const facts = Object.entries(snapshot).filter(
    ([key]) => key in snapshotFieldLabels,
  );
  return (
    <div className="grid gap-2">
      {excerpt ? (
        <p className="whitespace-pre-wrap break-words rounded-[10px] bg-secondary/45 px-3 py-2.5 text-sm leading-6">
          {excerpt}
        </p>
      ) : null}
      {facts.length ? (
        <dl className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
          {facts.map(([key, value]) => (
            <div key={key} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
              <dt className="text-muted-foreground">{snapshotFieldLabels[key]}</dt>
              <dd className="min-w-0 break-words font-medium">{snapshotValue(value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
type CaseAssignee = {
  userId: string;
  nickname: string;
  role: "admin" | "reviewer";
};
type CaseListResponse = {
  items: ModerationCaseViewModel[];
  nextCursor: string | null;
  assignees: CaseAssignee[];
};
type MessageEvidence = {
  privacyNotice: string;
  messages: Array<{
    id: string;
    senderName: string;
    body: string;
    kind: string;
    createdAt: string;
    reported: boolean;
  }>;
};
type CaseConversationMessage = {
  id: string;
  sender: { id: string; nickname: string };
  kind: string;
  body: string | null;
  auditStatus: string;
  status: "deleted" | "recalled" | "retained";
  reported: boolean;
  createdAt: string;
};
type CaseConversationPage = {
  messages: CaseConversationMessage[];
  nextCursor: string | null;
  expiresAt: string;
  privacyNotice: string;
};
type CaseConversationGrantResponse = {
  grantId: string;
  caseId: string;
  conversationId: string;
  expiresAt: string;
  scope: "reported_case_conversation";
};
type AdminAppeal = AppealViewModel & {
  appellant: { id: string; nickname: string };
};
type AdminAppealDetail = AdminAppeal & {
  allowedAdjustments: ModerationActionType[];
  reviewContext: CaseDetail["reviewContext"];
  audit: Array<{
    id: string;
    eventType: string;
    note: string;
    actorName: string;
    createdAt: string;
  }>;
};
type AuditItem = {
  id: string;
  eventType: string;
  entityType: string;
  entityId: string;
  actorName: string;
  note: string;
  result?: string;
  createdAt: string;
};
type AppealListResponse = AdminListPage<AdminAppeal>;
type AuditListResponse = AdminListPage<AuditItem>;

const targetTypeLabels: Record<ModerationTargetType, string> = {
  post: "帖子",
  comment: "评论",
  message: "聊天消息",
  user: "用户",
  circle: "圈子",
  organization: "校园组织",
  transaction: "协作事项",
};

function actionsForTarget(
  targetType: ModerationTargetType,
  staffRole: AdminRole,
) {
  const actions: ModerationActionType[] = [];
  if (["post", "comment", "message"].includes(targetType)) {
    actions.push("content_hide", "user_warning");
    if (["post", "comment"].includes(targetType)) {
      actions.push("content_remove");
    }
  } else if (targetType === "user") {
    actions.push(
      "user_warning",
      "posting_restrict",
      "dm_restrict",
      "account_suspend",
    );
  } else if (["circle", "organization"].includes(targetType)) {
    actions.push("user_warning");
  }
  if (staffRole === "admin") {
    if (targetType === "circle") actions.push("circle_freeze");
    if (targetType === "organization") actions.push("organization_freeze");
  }
  return actions;
}

function governanceActionCopy(
  actionType: ModerationActionType,
  targetType: ModerationTargetType,
) {
  const target = targetTypeLabels[targetType];
  const copy: Record<ModerationActionType, { label: string; consequence: string }> = {
    content_hide: {
      label: `限制此${target}展示（不处罚账号）`,
      consequence: "目标内容将停止正常展示；作者账号本身不会因此被限制。",
    },
    content_remove: {
      label: `移除此${target}（不封禁账号）`,
      consequence: "目标内容将被平台移除；不会自动封禁、停用或限制作者账号。",
    },
    user_warning: {
      label: "警告该作者（不限制功能）",
      consequence: "作者会收到规则警告，但发布、私信和登录能力不会被限制。",
    },
    posting_restrict: {
      label: "限制该作者发布（指定期限）",
      consequence: "仅限制发布相关写入；不会删除既有内容，也不会限制私信或登录。",
    },
    dm_restrict: {
      label: "限制该作者私信（指定期限）",
      consequence: "仅限制私信发送能力；不会删除历史消息，也不会限制发布或登录。",
    },
    account_suspend: {
      label: "临时停用该作者账号（指定期限）",
      consequence: "账号在期限内无法正常使用；内容移除仍需单独执行。",
    },
    circle_freeze: {
      label: "冻结此圈子（保留数据）",
      consequence: "圈子将停止正常运营，历史数据保留并可通过复核恢复。",
    },
    organization_freeze: {
      label: "冻结此实体账号（保留数据）",
      consequence: "实体账号将停止正常运营，历史数据保留并可通过复核恢复。",
    },
  };
  return copy[actionType];
}

export function ServerAdminGovernanceClient({
  section,
  staffRole,
  staffUserId,
  allowedSections,
}: {
  section: GovernanceSection;
  staffRole: AdminRole;
  staffUserId: string;
  allowedSections: AdminSection[];
}) {
  return (
    <main className="min-w-0 px-4 pb-16 pt-5 sm:px-6 lg:px-8 lg:pt-7">
      {section === "overview" ? <OverviewPanel staffRole={staffRole} allowedSections={allowedSections} /> : null}
      {section === "cases" ? (
        <CasesPanel staffRole={staffRole} staffUserId={staffUserId} />
      ) : null}
      {section === "appeals" ? <AppealsPanel staffRole={staffRole} /> : null}
      {section === "audit" ? <AuditPanel /> : null}
    </main>
  );
}

function PageHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <AdminPageHeader
      eyebrow="校园同学圈治理后台"
      title={title}
      description={subtitle}
    />
  );
}

function OverviewPanel({ staffRole, allowedSections }: { staffRole: AdminRole; allowedSections: AdminSection[] }) {
  const [days, setDays] = useState<7 | 30 | 90>(7);
  const query = useQuery({
    queryKey: ["admin", "overview", days],
    queryFn: () => apiRequest<Overview>(`/api/admin/overview?days=${days}`),
  });
  const system = useQuery({
    queryKey: ["admin", "system-status", "overview"],
    queryFn: () => apiRequest<SystemHealthViewModel>("/api/admin/system-status"),
    enabled: staffRole === "admin",
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const sections = [
    {
      key: "audience",
      title: "用户活跃",
      description: "日活和周活来自真实活跃分钟记录。",
      cards: [
        {
          key: "newUsers",
          label: "新增用户",
          icon: UserPlus,
          value: query.data?.audience.newUsers,
        },
        {
          key: "dailyActiveUsers",
          label: "过去 24 小时活跃",
          icon: Activity,
          value: query.data?.audience.dailyActiveUsers,
        },
        {
          key: "weeklyActiveUsers",
          label: "过去 7 天活跃",
          icon: Users,
          value: query.data?.audience.weeklyActiveUsers,
        },
      ],
    },
    {
      key: "activity",
      title: "内容与连接",
      description: "仅统计当前日期范围内真实创建的数据。",
      cards: [
        {
          key: "newPosts",
          label: "新增内容",
          icon: MessageSquareText,
          value: query.data?.activity.newPublicPosts,
        },
        {
          key: "newComments",
          label: "新增评论",
          icon: MessageCircle,
          value: query.data?.activity.newPublicComments,
        },
        {
          key: "newConversations",
          label: "新增会话",
          icon: CircleDot,
          value: query.data?.activity.newConversations,
        },
        {
          key: "activeCircles",
          label: "活跃用户圈子",
          icon: Users,
          value: query.data?.activity.activeUserCreatedCircles,
        },
      ],
    },
    {
      key: "trust",
      title: "信任与治理",
      description: "举报处理时间只计算本日期范围内已结案案件。",
      cards: [
        {
          key: "verificationApplications",
          label: "认证申请",
          icon: Users,
          value: query.data?.trust.verificationApplications,
        },
        {
          key: "pendingVerifications",
          label: "待身份审核",
          icon: Users,
          value: query.data?.trust.pendingVerifications,
        },
        {
          key: "reportsCreated",
          label: "新增举报",
          icon: ShieldAlert,
          value: query.data?.trust.reportsCreated,
        },
        {
          key: "openCases",
          label: "待处理案件",
          icon: ShieldAlert,
          value: query.data?.trust.openCases,
        },
        {
          key: "openAppeals",
          label: "待复核申诉",
          icon: FileClock,
          value: query.data?.trust.openAppeals,
        },
        {
          key: "activeRestrictions",
          label: "生效中限制",
          icon: AlertTriangle,
          value: query.data?.trust.activeRestrictions,
        },
        {
          key: "averageReportHandlingHours",
          label: "平均处理时间",
          icon: CheckCircle2,
          value:
            query.data?.trust.averageReportHandlingHours == null
              ? "暂无"
              : `${query.data.trust.averageReportHandlingHours} 小时`,
        },
      ],
    },
    {
      key: "growth",
      title: "成长与荣誉",
      description: "获得与升级均来自数据库授予记录，不使用演示统计。",
      cards: [
        {
          key: "badgesAwarded",
          label: "徽章获得",
          icon: Award,
          value: query.data?.growth.badgesAwarded,
        },
        {
          key: "badgeUpgrades",
          label: "徽章升级",
          icon: Award,
          value: query.data?.growth.badgeUpgrades,
        },
      ],
    },
  ];
  return (
    <div className="mx-auto max-w-[1160px]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <PageHeading
          title="校园同学圈总控台"
          subtitle={`当前权限：${staffRole === "admin" ? "创始人" : "审核员"}。先看现在有没有问题，再进入具体工作队列。`}
        />
        <div
          aria-label="统计日期范围"
          className="grid w-full grid-cols-3 rounded-[12px] border border-border bg-card p-1 sm:w-auto"
        >
          {([7, 30, 90] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setDays(value)}
              className={cn(
                "min-h-10 min-w-20 rounded-[9px] px-3 text-sm font-medium transition-colors",
                days === value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary",
              )}
            >
              {value} 天
            </button>
          ))}
        </div>
      </div>

      <AdminWorkQueue allowedSections={allowedSections} counts={query.data?.trust} loading={query.isLoading} failed={query.isError} refreshing={query.isFetching} onRetry={() => void query.refetch()} />

      <section className="mt-6">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div><h2 className="font-semibold">产品实时概况</h2><p className="mt-1 text-xs text-muted-foreground">全部来自当前数据库，不使用占位统计。</p></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["有效用户", query.data?.product.liveUsers, "今日新增", `+${query.data?.product.todayNewUsers ?? 0}`],
            ["公开内容", query.data?.product.publicPublishedPosts, "今日新增", `+${query.data?.product.todayPublicPosts ?? 0}`],
            ["公开评论", query.data?.product.publicComments, "今日新增", `+${query.data?.product.todayPublicComments ?? 0}`],
            ["用户创建圈子", query.data?.product.userCreatedCircles, "当前范围活跃", `${query.data?.activity.activeUserCreatedCircles ?? 0}`],
          ].map(([label, value, trendLabel, trendValue]) => (
            <article key={String(label)} className="rounded-[16px] border border-border bg-card p-4 transition-shadow duration-200 hover:shadow-[0_8px_22px_rgba(28,40,56,0.10)]">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-2 text-2xl font-semibold tabular-nums">{query.isLoading || query.isError ? "—" : String(value ?? "—")}</p>
              <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <ArrowUpRight className="size-3.5" />
                {trendLabel} {query.isLoading || query.isError ? "—" : trendValue}
              </p>
            </article>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
          公开内容与评论只统计已发布、审核通过、公开可见且作者账号有效的数据；用户创建圈子不包含系统预置和功能圈。
        </p>
      </section>

      {!query.isError && query.data?.contentTrend && query.data?.postTypeDistribution ? (
        <section className="mt-7">
          <AdminOverviewTrend
            trend={query.data.trends ?? query.data.contentTrend}
            distribution={query.data.postTypeDistribution}
            retention={query.data.retention}
            sla={query.data.moderationSla}
            structure={query.data.contentStructure}
          />
        </section>
      ) : null}
      <details className="mt-5 rounded-[16px] border border-border bg-card p-4">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">校园即时巡查与任务运营</summary>
        <div className="mt-3 grid gap-4"><CampusNowPanel /><MissionsPanel staffRole={staffRole} /></div>
      </details>

      {staffRole === "admin" ? (
        <section className="mt-7">
          {system.isError ? (
            <div className="rounded-[16px] border border-destructive/30 bg-card p-5 text-sm text-destructive">生产运行快照读取失败，请进入“数据与系统”查看详细状态。</div>
          ) : system.data?.operations ? (
            <AdminOperationalSnapshotView snapshot={system.data.operations} compact />
          ) : (
            <div className="h-56 animate-pulse rounded-[16px] bg-secondary/55" aria-label="正在读取生产运行状态" />
          )}
        </section>
      ) : null}

      {query.isError ? (
        <section className="mt-6 rounded-[16px] border border-destructive/30 bg-card p-5">
          <p className="font-semibold">运营数据加载失败</p>
          <p className="mt-1 text-sm text-muted-foreground">
            数据不会以缓存或假数字替代，请稍后重试。
          </p>
          <Button className="mt-4" variant="outline" onClick={() => query.refetch()}>
            <RefreshCw className="size-4" />
            重新加载
          </Button>
        </section>
      ) : (
        sections.map((section) => (
          <details key={section.key} className="mt-5 rounded-[16px] border border-border bg-card p-4">
            <summary className="min-h-11 cursor-pointer list-none py-2">
              <h2 className="font-semibold">{section.title}</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {section.description}
              </p>
            </summary>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {query.isLoading
                ? section.cards.map((item) => (
                    <div
                      key={item.key}
                      className="h-28 animate-pulse rounded-[16px] bg-secondary/55"
                    />
                  ))
                : section.cards.map((item) => {
                    const Icon = item.icon;
                    return (
                      <article
                        key={item.key}
                        className="rounded-[16px] border border-border bg-card p-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex size-9 items-center justify-center rounded-[10px] bg-secondary text-muted-foreground">
                            <Icon className="size-4" />
                          </span>
                          <strong className="text-2xl tabular-nums">
                            {item.value ?? "—"}
                          </strong>
                        </div>
                        <p className="mt-4 text-sm font-semibold">{item.label}</p>
                      </article>
                    );
                  })}
            </div>
          </details>
        ))
      )}
      <section className="mt-6 rounded-[16px] border border-border bg-card p-5">
        <h2 className="font-semibold">本轮治理边界</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          举报只是线索；只有具体治理处置才会改变内容或账号状态。审核员可处理内容，并执行最长 30 天的禁发或禁私信、最长 7 天的账号停用；永久处罚、资源冻结与治理人员账号管理仅限创始人。
        </p>
      </section>
    </div>
  );
}

function replaceCaseView(patch: Partial<AdminCaseView>) {
  const current = new URLSearchParams(window.location.search);
  if (!["cases", "reports"].includes(current.get("section") ?? "")) return;
  const params = updateAdminCaseQuery(current, patch);
  const next = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(null, "", next);
  }
}

function replaceAppealView(appealId: string) {
  const current = new URLSearchParams(window.location.search);
  if (current.get("section") !== "appeals") return;
  if (appealId) current.set("appeal", appealId);
  else {
    current.delete("appeal");
    current.delete("deepLink");
  }
  const next = `${window.location.pathname}?${current.toString()}${window.location.hash}`;
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(null, "", next);
  }
}

function CasesPanel({
  staffRole,
  staffUserId,
}: {
  staffRole: AdminRole;
  staffUserId: string;
}) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const view = readAdminCaseView(searchParams);
  const { status, targetType, assignedTo, search } = view;
  const [actionType, setActionType] = useState<ModerationActionType>("content_hide");
  const [reasonCode, setReasonCode] = useState<ModerationReasonCode>("spam");
  const [userMessage, setUserMessage] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [durationDays, setDurationDays] = useState<number | null>(7);
  const [notice, setNotice] = useState("");
  const [confirmAction, setConfirmAction] = useState(false);
  const [confirmNoViolation, setConfirmNoViolation] = useState(false);
  const [showMessageEvidence, setShowMessageEvidence] = useState(false);
  const [showCaseConversation, setShowCaseConversation] = useState(false);
  const [caseConvReason, setCaseConvReason] = useState("");
  const [caseConvGrantId, setCaseConvGrantId] = useState<string | null>(null);
  const list = useInfiniteQuery({
    queryKey: [
      "admin",
      "moderation-cases",
      status,
      targetType,
      assignedTo,
      search,
    ],
    queryFn: ({ pageParam }) =>
      apiRequest<CaseListResponse>(
        `/api/admin/moderation-cases?status=${status}&targetType=${targetType}&assignedTo=${assignedTo}&q=${encodeURIComponent(search)}&limit=${ADMIN_LIST_UI_PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: 1,
  });
  const caseItems = useMemo(
    () => flattenAdminListPages(list.data?.pages, (item) => item.id),
    [list.data?.pages],
  );
  const caseAssignees = list.data?.pages[0]?.assignees ?? [];
  const firstCaseId = caseItems[0]?.id ?? "";
  const selectedId = view.caseId || firstCaseId;
  useEffect(() => {
    if (!view.caseId && firstCaseId) replaceCaseView({ caseId: firstCaseId });
  }, [view.caseId, firstCaseId, searchParams]);
  const detail = useQuery({
    queryKey: ["admin", "moderation-case", selectedId],
    queryFn: () => apiRequest<CaseDetail | null>(`/api/admin/moderation-cases/${selectedId}`),
    enabled: Boolean(selectedId),
  });
  const requestCaseConversation = useMutation({
    mutationFn: () =>
      apiRequest<CaseConversationGrantResponse>(
        `/api/admin/moderation-cases/${selectedId}/conversation-access`,
        {
          method: "POST",
          body: JSON.stringify({
            reason: caseConvReason.trim(),
            idempotencyKey: crypto.randomUUID(),
          }),
        },
      ),
    onSuccess: (data) => {
      setCaseConvGrantId(data.grantId);
      setShowCaseConversation(true);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const caseConversation = useInfiniteQuery({
    queryKey: [
      "admin",
      "moderation-case",
      selectedId,
      "conversation-access",
      caseConvGrantId,
    ],
    queryFn: ({ pageParam }) => {
      if (!caseConvGrantId) throw new Error("missing_case_conversation_grant");
      const cursor = pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : "";
      return apiRequest<CaseConversationPage>(
        `/api/admin/moderation-cases/${selectedId}/conversation-access?grantId=${encodeURIComponent(caseConvGrantId)}${cursor}&limit=30`,
      );
    },
    enabled:
      Boolean(caseConvGrantId) &&
      showCaseConversation &&
      detail.data?.item.targetType === "message",
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: 1,
  });
  const caseConversationMessages = useMemo(() => {
    const merged = (caseConversation.data?.pages ?? []).flatMap(
      (page) => page.messages,
    );
    return [...merged].sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  }, [caseConversation.data?.pages]);
  const caseConversationExpiresAt =
    caseConversation.data?.pages[0]?.expiresAt ?? null;
  const caseConversationPrivacyNotice =
    caseConversation.data?.pages[0]?.privacyNotice ?? "";
  const messageEvidence = useQuery({
    queryKey: ["admin", "moderation-case", selectedId, "message-evidence"],
    queryFn: () =>
      apiRequest<MessageEvidence>(
        `/api/admin/moderation-cases/${selectedId}/message-evidence`,
      ),
    enabled:
      Boolean(selectedId) &&
      showMessageEvidence &&
      detail.data?.item.targetType === "message",
  });
  useEffect(() => {
    setShowMessageEvidence(false);
    setShowCaseConversation(false);
    setCaseConvReason("");
    setCaseConvGrantId(null);
    if (!detail.data) return;
    const firstAction = actionsForTarget(
      detail.data.item.targetType,
      staffRole,
    )[0];
    if (firstAction) setActionType(firstAction);
  }, [detail.data?.item.id, detail.data?.item.targetType, staffRole]);
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin", "moderation-cases"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "moderation-case"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "overview"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "audit"] }),
      queryClient.invalidateQueries({ queryKey: ["admin", "appeals"] }),
    ]);
  };
  const update = useMutation({
    mutationFn: (input: {
      operation: "claim" | "assign" | "release" | "no_violation";
      assignedTo?: string | null;
    }) =>
      apiRequest(`/api/admin/moderation-cases/${selectedId}`, {
        method: "PATCH",
        body: JSON.stringify({
          operation: input.operation,
          assignedTo: input.assignedTo,
          expectedVersion: detail.data?.item.version,
          note: internalNote.trim() || (input.operation === "no_violation" ? "人工复核未发现违规" : ""),
        }),
      }),
    onSuccess: async (_, input) => {
      setConfirmNoViolation(false);
      const msg = input.operation === "no_violation"
          ? "已确认未发现违规：对象退出活跃队列。"
          : "案件状态已更新。";
      adminToast(msg);
      if (input.operation === "no_violation") setInternalNote("");
      await refresh();
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const applyAction = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/moderation-cases/${selectedId}/actions`, {
        method: "POST",
        body: JSON.stringify({
          actionType,
          reasonCode,
          userMessage,
          internalNote,
          expectedVersion: detail.data?.item.version,
          expiresAt:
            !["posting_restrict", "dm_restrict", "account_suspend"].includes(
              actionType,
            ) || durationDays === null
              ? null
              : new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString(),
          idempotencyKey: crypto.randomUUID(),
        }),
      }),
    onSuccess: async () => {
      setConfirmAction(false);
      adminToast("治理处置已执行并通知相关用户。");
      setUserMessage("");
      setInternalNote("");
      await refresh();
    },
    onError: (error) => {
      setConfirmAction(false);
      setNotice(errorMessage(error));
    },
  });
  const allowedActions = detail.data
    ? actionsForTarget(detail.data.item.targetType, staffRole)
    : [];
  const assignedStaffId = detail.data?.item.assignedTo ?? null;
  const assignedToViewer = assignedStaffId === staffUserId;
  const canActOnCase = staffRole === "admin" || !assignedStaffId || assignedToViewer;
  const canReleaseAssignment =
    assignedToViewer || (staffRole === "admin" && Boolean(assignedStaffId));
  /**
   * 一键处置：把「领取 → 填原因/说明 → 确认」压成一次点击。
   * 保留既有安全语义：未领取时先自动 claim；服务端仍写入完整审计与用户可见说明。
   */
  const quickCaseAction = useMutation({
    mutationFn: async (kind: "no_violation" | "hide" | "warn") => {
      if (!detail.data) throw new Error("案件尚未加载完成，请稍后再试。");
      let version = detail.data.item.version;
      if (!detail.data.item.assignedTo) {
        await apiRequest(`/api/admin/moderation-cases/${selectedId}`, {
          method: "PATCH",
          body: JSON.stringify({
            operation: "claim",
            expectedVersion: version,
            note: "一键处置前自动领取",
          }),
        });
        const fresh = await apiRequest<CaseDetail>(
          `/api/admin/moderation-cases/${selectedId}`,
        );
        version = fresh.item.version;
      }
      if (kind === "no_violation") {
        await apiRequest(`/api/admin/moderation-cases/${selectedId}`, {
          method: "PATCH",
          body: JSON.stringify({
            operation: "no_violation",
            expectedVersion: version,
            note: internalNote.trim() || "一键通过：人工复核未发现违规",
          }),
        });
        return "已一键通过，案件退出活跃队列。";
      }
      const actionType: ModerationActionType =
        kind === "hide" ? "content_hide" : "user_warning";
      const reasonCode: ModerationReasonCode = "other";
      const userMessage =
        kind === "hide"
          ? `你的这条内容因「${moderationReasonLabels[reasonCode]}」被限制展示。如有异议，可在 设置 → 安全与反馈 中提交申诉。`
          : `提醒你：这条内容可能「${moderationReasonLabels[reasonCode]}」。请留意后续发言，如有异议可在 设置 → 安全与反馈 中提交申诉。`;
      await apiRequest(`/api/admin/moderation-cases/${selectedId}/actions`, {
        method: "POST",
        body: JSON.stringify({
          actionType,
          reasonCode,
          userMessage,
          internalNote: internalNote.trim() || "一键处置",
          expectedVersion: version,
          expiresAt: null,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      return kind === "hide"
        ? "已一键隐藏内容并通知作者。"
        : "已一键警告作者并记录。";
    },
    onSuccess: async (message) => {
      adminToast(message);
      const index = caseItems.findIndex((item) => item.id === selectedId);
      const next = caseItems[index + 1] ?? caseItems[index - 1];
      await refresh();
      if (next) replaceCaseView({ caseId: next.id });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const quickActionsDisabled = !canActOnCase || quickCaseAction.isPending;
  /** 列表/批量用：对任意案件执行「一键通过」，必要时自动领取。 */
  const quickResolveCaseById = async (caseId: string) => {
    const fresh = await apiRequest<CaseDetail>(
      `/api/admin/moderation-cases/${caseId}`,
    );
    const assigned = fresh.item.assignedTo ?? null;
    const allowed =
      staffRole === "admin" || !assigned || assigned === staffUserId;
    if (!allowed) throw new Error("该案件由其他同事处理中，请先转交或换人。");
    let version = fresh.item.version;
    if (!assigned) {
      await apiRequest(`/api/admin/moderation-cases/${caseId}`, {
        method: "PATCH",
        body: JSON.stringify({
          operation: "claim",
          expectedVersion: version,
          note: "一键通过前自动领取",
        }),
      });
      const claimed = await apiRequest<CaseDetail>(
        `/api/admin/moderation-cases/${caseId}`,
      );
      version = claimed.item.version;
    }
    await apiRequest(`/api/admin/moderation-cases/${caseId}`, {
      method: "PATCH",
      body: JSON.stringify({
        operation: "no_violation",
        expectedVersion: version,
        note: "一键通过：人工复核未发现违规",
      }),
    });
  };
  const listQuickApprove = useMutation({
    mutationFn: (caseId: string) => quickResolveCaseById(caseId),
    onSuccess: async () => {
      adminToast("已一键通过。");
      await refresh();
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const batchQuickApprove = useMutation({
    mutationFn: async () => {
      const targets = caseItems.filter(
        (item) =>
          (item.status === "open" || item.status === "in_review") &&
          (staffRole === "admin" ||
            !item.assignedTo ||
            item.assignedTo === staffUserId),
      );
      let done = 0;
      const failed: string[] = [];
      for (const item of targets) {
        try {
          await quickResolveCaseById(item.id);
          done += 1;
        } catch {
          failed.push(item.targetTitle);
        }
      }
      return { done, failed };
    },
    onSuccess: async ({ done, failed }) => {
      adminToast(
        failed.length
          ? `批量通过 ${done} 条，${failed.length} 条失败，请逐条核对。`
          : `已批量通过 ${done} 条。`,
      );
      await refresh();
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const batchCandidates = caseItems.filter(
    (item) =>
      (item.status === "open" || item.status === "in_review") &&
      (staffRole === "admin" ||
        !item.assignedTo ||
        item.assignedTo === staffUserId),
  ).length;
  /** 详细处置时一键填入用户可见说明，避免手打；仍可编辑。 */
  const userMessageTemplate = (
    type: ModerationActionType,
    reason: ModerationReasonCode,
  ) => {
    const label = moderationReasonLabels[reason];
    if (type === "content_hide" || type === "content_remove") {
      return `你的这条内容因「${label}」被${type === "content_hide" ? "限制展示" : "下架"}。如有异议，可在 设置 → 安全与反馈 中提交申诉。`;
    }
    if (
      type === "posting_restrict" ||
      type === "dm_restrict" ||
      type === "account_suspend"
    ) {
      return `你的账号因「${label}」被限制部分功能${durationDays ? `，期限 ${durationDays} 天` : ""}。如有异议，可在 设置 → 安全与反馈 中提交申诉。`;
    }
    if (type === "circle_freeze" || type === "organization_freeze") {
      return `你管理的圈子因「${label}」被暂时冻结。如有异议，可在 设置 → 安全与反馈 中提交申诉。`;
    }
    return `提醒你：这条内容可能「${label}」。请留意后续发言，如有异议可在 设置 → 安全与反馈 中提交申诉。`;
  };

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeading title="举报案件" subtitle="同一对象的开放举报会聚合为一个案件，证据快照与实时对象分开保存。" />
      <div className="mt-5 grid gap-3 xl:grid-cols-[minmax(240px,1fr)_180px_180px]">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            className="h-11 rounded-[11px] pl-9"
            placeholder="搜索对象、ID、举报原因或补充说明"
            onChange={(event) => replaceCaseView({ search: event.target.value })}
          />
        </div>
        <select
          aria-label="按举报对象筛选"
          value={targetType}
          className="h-11 rounded-[11px] border border-input bg-card px-3 text-sm"
          onChange={(event) => {
            replaceCaseView({ targetType: event.target.value as AdminCaseView["targetType"] });
          }}
        >
          <option value="all">全部对象</option>
          {Object.entries(targetTypeLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="按处理人筛选"
          value={assignedTo}
          className="h-11 rounded-[11px] border border-input bg-card px-3 text-sm"
          onChange={(event) => {
            replaceCaseView({ assignedTo: event.target.value });
          }}
        >
          <option value="all">全部处理人</option>
          <option value="me">由我处理</option>
          <option value="unassigned">尚未领取</option>
          {(assignedStaffId && !caseAssignees.some((assignee) => assignee.userId === assignedStaffId)
            ? [{ userId: assignedStaffId, nickname: "当前处理人" }, ...caseAssignees]
            : caseAssignees
          ).map((assignee) => (
            <option key={assignee.userId} value={assignee.userId}>
              {assignee.nickname}
            </option>
          ))}
        </select>
      </div>
      <div className="no-scrollbar mt-3 flex gap-1 overflow-x-auto rounded-[11px] bg-secondary/60 p-1">
          {[
            ["open", "待处理"],
            ["in_review", "处理中"],
            ["actioned", "已处置"],
            ["no_violation", "未违规"],
            ["all", "全部"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={cn(
                "min-h-9 rounded-[8px] px-3 text-xs font-semibold",
                status === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
              )}
              onClick={() => {
                replaceCaseView({ status: id as AdminCaseView["status"] });
              }}
            >
              {label}
            </button>
          ))}
      </div>
      {notice ? <p role="status" className="mt-3 rounded-[11px] bg-primary/10 p-3 text-sm text-primary">{notice}</p> : null}
      <div className="mt-4 grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className="max-h-[calc(100dvh-220px)] overflow-y-auto rounded-[16px] border border-border bg-card">
          {list.isLoading ? (
            <AdminTableSkeleton rows={6} columns={2} />
          ) : list.isError && !list.data ? (
            <div className="p-8 text-center">
              <p className="text-sm text-destructive">举报案件加载失败。</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3"
                onClick={() => void list.refetch()}
              >
                重试
              </Button>
            </div>
          ) : caseItems.length ? (
            <>
              <div className="divide-y divide-border/60">
                {batchCandidates > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-secondary/25 p-3">
                    <p className="text-xs text-muted-foreground">
                      当前页 {batchCandidates} 条可由你直接通过
                    </p>
                    <button
                      type="button"
                      className="min-h-9 rounded-[9px] border border-border px-3 text-xs font-semibold text-primary disabled:opacity-50"
                      disabled={batchQuickApprove.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `确定把当前页 ${batchCandidates} 条案件全部标记为「未违规」并结束吗？`,
                          )
                        ) {
                          batchQuickApprove.mutate();
                        }
                      }}
                    >
                      {batchQuickApprove.isPending ? "批量处理中…" : "本页全部一键通过"}
                    </button>
                  </div>
                ) : null}
                {caseItems.map((item) => (
                  <div
                    key={item.id}
                    className={cn(
                      selectedId === item.id
                        ? "bg-primary/[0.055]"
                        : "hover:bg-secondary/35",
                    )}
                  >
                    <button
                      type="button"
                      className="w-full p-4 pb-1 text-left"
                      onClick={() => replaceCaseView({ caseId: item.id })}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="line-clamp-2 font-semibold">
                          {item.targetTitle}
                        </p>
                        <Badge variant="secondary">{item.reportCount}</Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{targetTypeLabels[item.targetType]}</span>
                        <AdminPill tone={item.status === "open" || item.status === "in_review" ? "warning" : item.status === "no_violation" ? "neutral" : "success"}>
                          {moderationCaseStatusLabels[item.status]}
                        </AdminPill>
                        {item.snapshot?.automated === true ? (
                          <AdminPill tone="neutral">自动审核</AdminPill>
                        ) : null}
                        <span>{formatRelativeTime(item.updatedAt)}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {item.assignedToName
                          ? `处理人：${item.assignedToName}`
                          : "尚未领取"}
                      </p>
                    </button>
                    {item.status === "open" || item.status === "in_review" ? (
                      <div className="flex flex-wrap justify-end gap-2 px-4 pb-3">
                        <button
                          type="button"
                          className="min-h-8 rounded-[8px] border border-border px-2.5 text-[11px] font-semibold text-primary disabled:opacity-50"
                          disabled={listQuickApprove.isPending}
                          onClick={() => listQuickApprove.mutate(item.id)}
                        >
                          一键通过
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
              <AdminListPagination
                total={caseItems.length}
                hasMore={Boolean(list.hasNextPage)}
                isLoadingMore={list.isFetchingNextPage}
                isLoadMoreError={list.isFetchNextPageError}
                onLoadMore={() => {
                  if (!list.hasNextPage || list.isFetchingNextPage) return;
                  void list.fetchNextPage();
                }}
                onRetry={() => void list.fetchNextPage()}
              />
            </>
          ) : (
            <AdminTableEmpty title="暂无举报" description="当前筛选下没有待处理案件，社区氛围良好。" />
          )}
        </section>
        <section className="min-h-[520px] rounded-[16px] border border-border bg-card p-5">
          {!selectedId ? (
            <p className="flex min-h-80 items-center justify-center text-sm text-muted-foreground">选择一项案件查看详情</p>
          ) : detail.isLoading ? (
            <LoaderCircle className="mx-auto mt-32 size-6 animate-spin text-primary" />
          ) : detail.data ? (
            <div className="grid gap-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {targetTypeLabels[detail.data.item.targetType]}
                    </Badge>
                    <Badge variant="secondary">{moderationCaseStatusLabels[detail.data.item.status]}</Badge>
                  </div>
                  <h2 className="mt-3 text-xl font-semibold">{detail.data.item.targetTitle}</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {String(detail.data.item.snapshot.excerpt ?? "证据快照未包含正文摘要。")}
                  </p>
                </div>
                <Button type="button" variant="outline" size="icon" aria-label="刷新案件" onClick={() => void detail.refetch()}>
                  <RefreshCw className="size-4" />
                </Button>
              </div>
              <div className="rounded-[12px] border border-primary/25 bg-primary/[0.04] p-3">
                <p className="text-xs font-semibold text-primary">
                  一键处理（未领取时自动领取，并写入审计与用户可见说明）
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11"
                    disabled={quickActionsDisabled}
                    onClick={() => quickCaseAction.mutate("no_violation")}
                  >
                    {quickCaseAction.isPending ? "处理中…" : "一键通过（无违规）"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    disabled={quickActionsDisabled}
                    onClick={() => quickCaseAction.mutate("hide")}
                  >
                    一键隐藏内容
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11"
                    disabled={quickActionsDisabled}
                    onClick={() => quickCaseAction.mutate("warn")}
                  >
                    一键警告作者
                  </Button>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                  处理完会自动跳到下一条。需要指定具体原因、期限或内部备注时，再用下方「详细处置」。
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Metric label="举报数量" value={detail.data.reports.length} />
                <Metric label="案件版本" value={detail.data.item.version} />
                <Metric label="负责人" value={detail.data.item.assignedToName ?? "未领取"} />
                <Metric label="处罚记录" value={detail.data.actions.length} />
              </div>
              <section className="rounded-[14px] border border-border/70 bg-secondary/20 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">举报证据</h3>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      举报时快照不会随内容修改或删除而变化；当前状态单独显示。
                    </p>
                  </div>
                  <Badge variant={detail.data.currentTarget.available ? "secondary" : "outline"}>
                    {detail.data.currentTarget.available ? "当前对象可读取" : "当前对象已不可读取"}
                  </Badge>
                </div>
                {detail.data.currentTarget.snapshot ? (
                  <div className="mt-3 rounded-[12px] border border-border/60 bg-card p-3">
                    <p className="mb-2 text-xs font-bold text-muted-foreground">当前对象状态</p>
                    <SnapshotEvidence snapshot={detail.data.currentTarget.snapshot} />
                  </div>
                ) : null}
                <div className="mt-3 grid gap-3">
                  {detail.data.reports.map((report, index) => (
                    <article key={report.id} className="rounded-[12px] border border-border/70 bg-card p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                          第 {(detail.data?.reports.length ?? 0) - index} 次举报 · {report.reporter.nickname}
                        </span>
                        <time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString("zh-CN")}</time>
                      </div>
                      <div className="mt-3 grid gap-2 sm:grid-cols-[6rem_minmax(0,1fr)]">
                        <span className="text-xs text-muted-foreground">举报原因</span>
                        <p className="text-sm font-semibold">{report.reason}</p>
                        <span className="text-xs text-muted-foreground">补充说明</span>
                        <p className="whitespace-pre-wrap break-words text-sm leading-6">
                          {report.detail || "未填写补充说明"}
                        </p>
                      </div>
                      <details className="mt-3 rounded-[10px] bg-secondary/35 px-3 py-2">
                        <summary className="cursor-pointer text-xs font-semibold">查看举报时目标快照</summary>
                        <div className="mt-2">
                          <SnapshotEvidence snapshot={report.targetSnapshot} />
                        </div>
                      </details>
                    </article>
                  ))}
                </div>
              </section>
              {detail.data.reviewContext ? (
                <AdminModerationReviewContext
                  context={detail.data.reviewContext}
                />
              ) : null}
              {detail.data.item.status === "open" || detail.data.item.status === "in_review" ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 border-y border-border/60 py-4">
                    {!assignedStaffId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={update.isPending}
                        onClick={() => update.mutate({ operation: "claim" })}
                      >
                        领取案件
                      </Button>
                    ) : null}
                    {canReleaseAssignment ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={update.isPending}
                        onClick={() => update.mutate({ operation: "release" })}
                      >
                        {assignedToViewer ? "释放案件" : "解除指派"}
                      </Button>
                    ) : null}
                    {staffRole === "admin" ? (
                      <select
                        aria-label="指派案件处理人"
                        className="h-9 rounded-[9px] border border-input bg-background px-2 text-xs"
                        value={detail.data.item.assignedTo ?? ""}
                        onChange={(event) =>
                          update.mutate({
                            operation: "assign",
                            assignedTo: event.target.value,
                          })
                        }
                      >
                        <option value="" disabled>
                          指派处理人
                        </option>
                        {(assignedStaffId && !caseAssignees.some((assignee) => assignee.userId === assignedStaffId)
            ? [{ userId: assignedStaffId, nickname: "当前处理人" }, ...caseAssignees]
            : caseAssignees
          ).map((assignee) => (
                          <option key={assignee.userId} value={assignee.userId}>
                            {assignee.nickname}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={update.isPending || !canActOnCase}
                      title={!canActOnCase ? "请先领取案件，或交由当前处理人操作。" : undefined}
                      onClick={() => setConfirmNoViolation(true)}
                    >
                      确认当前对象无风险并结束案件
                    </Button>
                  </div>
                  {detail.data.item.targetType === "message" ? (
                    <div className="rounded-[12px] border border-border/70 bg-secondary/25 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold">私信证据</h3>
                          <p className="mt-1 text-xs text-muted-foreground">
                            只读取被举报消息前后各三条，并记录访问审计。
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setShowMessageEvidence((value) => !value)}
                        >
                          {showMessageEvidence ? "收起" : "查看有限上下文"}
                        </Button>
                      </div>
                      {showMessageEvidence ? (
                        messageEvidence.isLoading ? (
                          <LoaderCircle className="mx-auto my-6 size-5 animate-spin text-primary" />
                        ) : messageEvidence.data ? (
                          <div className="mt-3 space-y-2">
                            {messageEvidence.data.messages.map((message) => (
                              <div
                                key={message.id}
                                className={cn(
                                  "rounded-[10px] border px-3 py-2 text-sm",
                                  message.reported
                                    ? "border-destructive/35 bg-destructive/5"
                                    : "border-border bg-card",
                                )}
                              >
                                <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                                  <span>{message.senderName}</span>
                                  <span>{formatRelativeTime(message.createdAt)}</span>
                                </div>
                                <p className="mt-1 leading-6">{message.body}</p>
                              </div>
                            ))}
                            <p className="text-[11px] leading-5 text-muted-foreground">
                              {messageEvidence.data.privacyNotice}
                            </p>
                          </div>
                        ) : (
                          <p className="mt-3 text-xs text-destructive">
                            {messageEvidence.error
                              ? errorMessage(messageEvidence.error)
                              : "无法读取证据。"}
                          </p>
                        )
                      ) : null}
                    </div>
                  ) : null}
                  <div>
                  {detail.data.item.targetType === "message" ? (
                    <div className="rounded-[12px] border border-amber-300/50 bg-amber-50/40 p-3 dark:bg-amber-950/10">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold">完整会话（案件绑定·临时授权）</h3>
                          <p className="mt-1 text-xs text-muted-foreground">
                            有限上下文不足以判断时，可申请本案件会话 10 分钟临时访问；仅限该举报会话，打开与翻页全部记录审计，不提供全局私信浏览。
                          </p>
                        </div>
                        {caseConvGrantId ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setShowCaseConversation((value) => !value)}
                          >
                            {showCaseConversation ? "收起会话" : "展开会话"}
                          </Button>
                        ) : null}
                      </div>
                      {!caseConvGrantId ? (
                        <div className="mt-3 space-y-2">
                          <Textarea
                            value={caseConvReason}
                            className="min-h-20 rounded-[11px]"
                            placeholder="至少 10 个字，说明为何需要查看本案件的完整会话（写入审计）"
                            onChange={(event) => setCaseConvReason(event.target.value)}
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-muted-foreground">需已完成后台强登录与 MFA，授权 10 分钟后自动失效。</span>
                            <Button
                              type="button"
                              size="sm"
                              disabled={
                                caseConvReason.trim().length < 10 ||
                                requestCaseConversation.isPending
                              }
                              onClick={() => requestCaseConversation.mutate()}
                            >
                              {requestCaseConversation.isPending
                                ? "申请中…"
                                : "申请 10 分钟临时访问"}
                            </Button>
                          </div>
                          {requestCaseConversation.isError ? (
                            <p className="text-xs text-destructive">
                              {errorMessage(requestCaseConversation.error)}
                            </p>
                          ) : null}
                        </div>
                      ) : showCaseConversation ? (
                        caseConversation.isLoading ? (
                          <LoaderCircle className="mx-auto my-6 size-5 animate-spin text-primary" />
                        ) : (
                          <div className="mt-3 space-y-2">
                            {caseConversationExpiresAt ? (
                              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                授权到期：{new Date(caseConversationExpiresAt).toLocaleString("zh-CN")}，到期自动失效
                              </p>
                            ) : null}
                            {caseConversationMessages.map((message) => (
                              <div
                                key={message.id}
                                className={cn(
                                  "rounded-[10px] border px-3 py-2 text-sm",
                                  message.reported
                                    ? "border-destructive/35 bg-destructive/5"
                                    : "border-border bg-card",
                                )}
                              >
                                <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                                  <span>
                                    {message.sender.nickname}
                                    {message.reported ? " · 被举报消息" : ""}
                                  </span>
                                  <span>{formatRelativeTime(message.createdAt)}</span>
                                </div>
                                {message.status !== "retained" || message.body === null ? (
                                  <p className="mt-1 italic text-muted-foreground">
                                    {message.status === "deleted"
                                      ? "该消息已被删除，正文不可见"
                                      : message.status === "recalled"
                                        ? "该消息已撤回，正文不可见"
                                        : "正文不可见"}
                                  </p>
                                ) : (
                                  <p className="mt-1 leading-6">{message.body}</p>
                                )}
                              </div>
                            ))}
                            {caseConversation.hasNextPage ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={caseConversation.isFetchingNextPage}
                                onClick={() => void caseConversation.fetchNextPage()}
                              >
                                {caseConversation.isFetchingNextPage
                                  ? "加载中…"
                                  : "加载更早消息"}
                              </Button>
                            ) : null}
                            {caseConversation.isError ? (
                              <p className="text-xs text-destructive">
                                {errorMessage(caseConversation.error)}（授权可能已过期，可重新申请）
                              </p>
                            ) : null}
                            <p className="text-[11px] leading-5 text-muted-foreground">
                              {caseConversationPrivacyNotice}
                            </p>
                          </div>
                        )
                      ) : null}
                    </div>
                  ) : null}
                    <h3 className="font-semibold">执行治理处置</h3>
                    <p className="mt-1 text-xs text-muted-foreground">请选择固定原因，并分别填写用户可见说明与内部依据。</p>
                    {!canActOnCase ? <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">该案件已由其他工作人员领取；请先领取或转交后再处置。</p> : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {allowedActions.map((item) => (
                        <button
                          key={item}
                          type="button"
                          className={cn(
                            "min-h-10 rounded-[10px] border px-3 text-sm font-semibold",
                            actionType === item ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground",
                          )}
                          onClick={() => {
                            setActionType(item);
                            if (
                              staffRole === "reviewer" &&
                              item === "account_suspend" &&
                              (durationDays === null || durationDays > 7)
                            ) {
                              setDurationDays(7);
                            } else if (
                              staffRole === "reviewer" &&
                              ["posting_restrict", "dm_restrict"].includes(
                                item,
                              ) &&
                              durationDays === null
                            ) {
                              setDurationDays(7);
                            }
                          }}
                        >
                          {governanceActionCopy(
                            item,
                            detail.data!.item.targetType,
                          ).label}
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 grid gap-4 xl:grid-cols-2">
                      <label className="grid gap-2 text-sm font-semibold">
                        违规原因
                        <select
                          value={reasonCode}
                          className="h-11 rounded-[11px] border border-input bg-background px-3 text-sm"
                          onChange={(event) => setReasonCode(event.target.value as ModerationReasonCode)}
                        >
                          {MODERATION_REASON_CODES.map((code) => <option key={code} value={code}>{moderationReasonLabels[code]}</option>)}
                        </select>
                      </label>
                      {["posting_restrict", "dm_restrict", "account_suspend"].includes(actionType) ? (
                        <div>
                          <p className="text-sm font-semibold">处置期限</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {(staffRole === "reviewer" &&
                            actionType === "account_suspend"
                              ? [1, 7]
                              : [1, 7, 30]
                            ).map((days) => (
                              <button key={days} type="button" className={cn("min-h-10 rounded-[10px] border px-3 text-sm", durationDays === days ? "border-primary bg-primary/10 text-primary" : "border-border")} onClick={() => setDurationDays(days)}>{days} 天</button>
                            ))}
                            {staffRole === "admin" &&
                            !["posting_restrict", "dm_restrict"].includes(
                              actionType,
                            ) ? (
                              <button type="button" className={cn("min-h-10 rounded-[10px] border px-3 text-sm", durationDays === null ? "border-primary bg-primary/10 text-primary" : "border-border")} onClick={() => setDurationDays(null)}>无期限</button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                      <div className="grid gap-2 text-sm font-semibold xl:col-span-2">
                        <div className="flex items-center justify-between gap-2">
                          <span>用户可见说明</span>
                          <button
                            type="button"
                            className="min-h-8 rounded-[8px] border border-border px-2 text-xs font-semibold text-primary"
                            onClick={() =>
                              setUserMessage(userMessageTemplate(actionType, reasonCode))
                            }
                          >
                            填入模板
                          </button>
                        </div>
                        <Textarea value={userMessage} className="min-h-24 rounded-[11px]" placeholder="说明违反了什么规则、产生什么影响，以及可申诉时如何申诉" onChange={(event) => setUserMessage(event.target.value)} />
                      </div>
                      <label className="grid gap-2 text-sm font-semibold xl:col-span-2">
                        内部备注
                        <Textarea value={internalNote} className="min-h-20 rounded-[11px]" placeholder="记录证据判断、上下文和复核关注点，不向普通用户展示" onChange={(event) => setInternalNote(event.target.value)} />
                      </label>
                    </div>
                    {allowedActions.length ? (
                      <Button type="button" variant="destructive" className="mt-4" disabled={userMessage.trim().length < 10 || !canActOnCase} title={!canActOnCase ? "请先领取案件，或交由当前处理人操作。" : undefined} onClick={() => setConfirmAction(true)}>确认执行处置</Button>
                    ) : (
                      <p className="mt-4 text-sm text-muted-foreground">
                        当前对象没有可直接执行的治理动作，可记录为未违规或转交其他业务模块。
                      </p>
                    )}
                  </div>
                </>
              ) : null}
              {detail.data.actions.length ? (
                <div>
                  <h3 className="font-semibold">已记录处置</h3>
                  <div className="mt-2 divide-y divide-border/60 rounded-[12px] border border-border">
                    {detail.data.actions.map((action) => (
                      <div key={action.id} className="p-3 text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold">{moderationActionLabels[action.actionType]}</span>
                          <Badge variant={action.status === "active" ? "destructive" : "secondary"}>{action.status}</Badge>
                        </div>
                        <p className="mt-2 leading-6 text-muted-foreground">{action.userMessage}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">案件已不存在或无权查看。</p>
          )}
        </section>
      </div>
      <MockDialog
        open={confirmNoViolation}
        variant="confirm"
        title={`确认“${detail.data ? targetTypeLabels[detail.data.item.targetType] : "对象"}无风险并结束案件”`}
        description="当前对象会退出待处理队列；自动风险命中、举报证据和本次人工判断仍会保留在审计记录中。"
        onClose={() => setConfirmNoViolation(false)}
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => setConfirmNoViolation(false)}>取消</Button>
            <Button type="button" disabled={update.isPending} onClick={() => update.mutate({ operation: "no_violation" })}>{update.isPending ? "处理中..." : "确认无风险并结束"}</Button>
          </>
        }
      >
        <Textarea
          value={internalNote}
          className="min-h-24 rounded-[11px]"
          placeholder="至少 10 个字，记录人工核查依据；不向普通用户展示"
          onChange={(event) => setInternalNote(event.target.value)}
        />
      </MockDialog>
      <MockDialog
        open={confirmAction}
        variant="confirm"
        title={`确认执行“${detail.data ? governanceActionCopy(actionType, detail.data.item.targetType).label : moderationActionLabels[actionType]}”`}
        description={detail.data ? governanceActionCopy(actionType, detail.data.item.targetType).consequence : "该操作会写入不可变审计记录。"}
        onClose={() => setConfirmAction(false)}
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => setConfirmAction(false)}>取消</Button>
            <Button type="button" variant="destructive" disabled={applyAction.isPending} onClick={() => applyAction.mutate()}>{applyAction.isPending ? "执行中..." : "确认执行"}</Button>
          </>
        }
      />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-[11px] bg-secondary/45 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 truncate text-sm font-semibold">{value}</p></div>;
}

function AppealsPanel({ staffRole }: { staffRole: AdminRole }) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [queryText, setQueryText] = useState("");
  const [decision, setDecision] = useState<"upheld" | "adjusted" | "overturned">("upheld");
  const [replacementActionType, setReplacementActionType] =
    useState<ModerationActionType | "">("");
  const [replacementExpiresAt, setReplacementExpiresAt] = useState("");
  const [decisionNote, setDecisionNote] = useState("");
  const [notice, setNotice] = useState("");
  const list = useInfiniteQuery({
    queryKey: ["admin", "appeals", status, queryText],
    queryFn: ({ pageParam }) =>
      apiRequest<AppealListResponse>(
        `/api/admin/appeals?status=${status}&q=${encodeURIComponent(queryText)}&limit=${ADMIN_LIST_UI_PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: 1,
  });
  const appealItems = useMemo(
    () => flattenAdminListPages(list.data?.pages, (item) => item.id),
    [list.data?.pages],
  );
  const firstAppealId = appealItems[0]?.id ?? "";
  const requestedAppealId = searchParams.get("appeal") ?? "";
  const selectedId = requestedAppealId || firstAppealId;
  const explicitDeepLink = searchParams.get("deepLink") === "1" && Boolean(requestedAppealId);
  useEffect(() => {
    if (!requestedAppealId && firstAppealId) replaceAppealView(firstAppealId);
  }, [requestedAppealId, firstAppealId, searchParams]);
  useEffect(() => {
    if (!explicitDeepLink) return;
    setStatus("all");
    setSearch("");
    setQueryText("");
  }, [explicitDeepLink, requestedAppealId]);
  const detail = useQuery({
    queryKey: ["admin", "appeal", selectedId],
    queryFn: () =>
      apiRequest<AdminAppealDetail>(`/api/admin/appeals/${selectedId}`),
    enabled: Boolean(selectedId),
  });
  const selected = detail.data ?? null;
  useEffect(() => {
    setDecision("upheld");
    setReplacementActionType(detail.data?.allowedAdjustments[0] ?? "");
    setReplacementExpiresAt("");
  }, [detail.data?.id]);
  const decide = useMutation({
    mutationFn: () => {
      const replacementExpiresAtIso = replacementExpiresAt
        ? shanghaiLocalInputToIso(replacementExpiresAt)
        : null;
      if (replacementExpiresAt && !replacementExpiresAtIso) {
        throw new Error("新的到期时间无效，请按北京时间重新选择。");
      }
      return apiRequest(`/api/admin/appeals/${selectedId}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision,
          decisionNote:
            decisionNote.trim() ||
            (decision === "overturned"
              ? "复核结论：经重新核对证据，原处置依据不足，现撤销处置并恢复内容。"
              : decision === "adjusted"
                ? "复核结论：经重新核对证据，处置调整为当前判定，并在下方说明生效范围。"
                : "复核结论：经重新核对证据，原处置依据成立，维持不变。"),
          replacementActionType:
            decision === "adjusted" ? replacementActionType : undefined,
          replacementExpiresAt:
            decision === "adjusted" ? replacementExpiresAtIso : null,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
    },
    onSuccess: async () => {
      setDecisionNote("");
      setNotice("申诉复核结果已保存并通知用户。");
      await queryClient.invalidateQueries({ queryKey: ["admin", "appeals"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "appeal"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "moderation-cases"] });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  /** 一键复核：用模板结论替代手写，仍写入完整审计。 */
  const quickDecide = useMutation({
    mutationFn: (kind: "upheld" | "overturned") => {
      const decisionNote =
        kind === "overturned"
          ? "复核结论：经重新核对证据，原处置依据不足，现撤销处置并恢复内容。如有其他疑问可在 设置 → 安全与反馈 继续反馈。"
          : "复核结论：经重新核对证据，原处置依据成立，维持不变。如有其他疑问可在 设置 → 安全与反馈 继续反馈。";
      return apiRequest(`/api/admin/appeals/${selectedId}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision: kind,
          decisionNote,
          replacementExpiresAt: null,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
    },
    onSuccess: async (_, kind) => {
      setDecisionNote("");
      setNotice(
        kind === "overturned"
          ? "已一键撤销原处置，内容恢复并通知用户。"
          : "已一键维持原处置并通知用户。",
      );
      await queryClient.invalidateQueries({ queryKey: ["admin", "appeals"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "appeal"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "moderation-cases"] });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  return (
    <div className="mx-auto max-w-[1120px]">
      <PageHeading
        title="申诉复核"
        subtitle={
          staffRole === "reviewer"
            ? "可复核其他工作人员作出的处置；自己执行的处置必须交由他人复核。"
            : "复核只能维持、降低或撤销处罚，不能借申诉加重处置。"
        }
      />
      {notice ? <p role="status" className="mt-3 rounded-[11px] bg-primary/10 p-3 text-sm text-primary">{notice}</p> : null}
      <form
        className="mt-5 grid gap-2 sm:grid-cols-[minmax(220px,1fr)_160px_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          setQueryText(search.trim());
          replaceAppealView("");
        }}
      >
        <Input
          value={search}
          aria-label="搜索申诉"
          placeholder="搜索申诉人或陈述"
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="申诉状态"
          value={status}
          className="h-10 rounded-[10px] border border-input bg-card px-3 text-sm"
          onChange={(event) => {
            setStatus(event.target.value);
            replaceAppealView("");
          }}
        >
          <option value="all">全部状态</option>
          {Object.entries(appealStatusLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline">
          <Search className="size-4" />
          搜索
        </Button>
      </form>
      <div className="mt-5 grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className="overflow-hidden rounded-[16px] border border-border bg-card">
          {list.isLoading ? (
            <AdminTableSkeleton rows={6} columns={2} />
          ) : list.isError && !list.data ? (
            <div className="p-8 text-center">
              <p className="text-sm text-destructive">申诉列表加载失败。</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3"
                onClick={() => void list.refetch()}
              >
                重试
              </Button>
            </div>
          ) : appealItems.length ? (
            <>
              <div className="divide-y divide-border/60">
                {appealItems.map((appeal) => (
                  <button
                    key={appeal.id}
                    type="button"
                    className={cn(
                      "w-full p-4 text-left",
                      selectedId === appeal.id
                        ? "bg-primary/[0.055]"
                        : "hover:bg-secondary/35",
                    )}
                    onClick={() => replaceAppealView(appeal.id)}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold">
                        {appeal.appellant.nickname}
                      </p>
                      <Badge variant="secondary">
                        {appealStatusLabels[appeal.status]}
                      </Badge>
                    </div>
                    <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                      {appeal.statement}
                    </p>
                  </button>
                ))}
              </div>
              <AdminListPagination
                total={appealItems.length}
                hasMore={Boolean(list.hasNextPage)}
                isLoadingMore={list.isFetchingNextPage}
                isLoadMoreError={list.isFetchNextPageError}
                onLoadMore={() => {
                  if (!list.hasNextPage || list.isFetchingNextPage) return;
                  void list.fetchNextPage();
                }}
                onRetry={() => void list.fetchNextPage()}
              />
            </>
          ) : (
            <p className="p-8 text-center text-sm text-muted-foreground">
              暂无申诉
            </p>
          )}
        </section>
        <section className="min-h-96 rounded-[16px] border border-border bg-card p-5">
          {detail.isLoading ? (
            <LoaderCircle className="mx-auto mt-28 size-6 animate-spin text-primary" />
          ) : detail.isError ? (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-destructive">申诉详情加载失败或记录不存在。</p>
              {firstAppealId ? <Button type="button" variant="outline" onClick={() => replaceAppealView(firstAppealId)}>返回第一条申诉</Button> : null}
            </div>
          ) : selected ? (
            <div key={selected.id} className="detail-enter">
              <div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{moderationActionLabels[selected.action.actionType]}</Badge><Badge variant="secondary">{appealStatusLabels[selected.status]}</Badge></div>
              <h2 className="mt-4 text-lg font-semibold">{selected.appellant.nickname} 的申诉</h2>
              <p className="mt-3 rounded-[12px] bg-secondary/45 p-4 text-sm leading-6">{selected.statement}</p>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">原处置说明：{selected.action.userMessage}</p>
              <Button asChild size="sm" variant="outline" className="mt-3">
                <Link href={`/admin?section=cases&case=${selected.action.caseId}&status=all`}>查看原处置案件</Link>
              </Button>
              {selected.reviewContext ? <div className="mt-5"><AdminModerationReviewContext context={selected.reviewContext} /></div> : null}
              {["submitted", "in_review"].includes(selected.status) ? (
                <div className="mt-5 border-t border-border/60 pt-5">
                  <div className="rounded-[12px] border border-primary/25 bg-primary/[0.04] p-3">
                    <p className="text-xs font-semibold text-primary">一键复核（自动写入结论模板）</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-11"
                        disabled={quickDecide.isPending}
                        onClick={() => quickDecide.mutate("overturned")}
                      >
                        一键撤销处置（恢复内容）
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        disabled={quickDecide.isPending}
                        onClick={() => quickDecide.mutate("upheld")}
                      >
                        一键维持原处置
                      </Button>
                    </div>
                    <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                      需要调整处置等级或期限时，用下方详细复核。
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(["upheld", "adjusted", "overturned"] as const)
                      .filter(
                        (item) =>
                          item !== "adjusted" ||
                          selected.allowedAdjustments.length > 0,
                      )
                      .map((item) => (
                        <button key={item} type="button" className={cn("min-h-10 rounded-[10px] border px-3 text-sm font-semibold", decision === item ? "border-primary bg-primary/10 text-primary" : "border-border")} onClick={() => setDecision(item)}>{item === "upheld" ? "维持原处置" : item === "adjusted" ? "调整处置" : "撤销处置"}</button>
                      ))}
                  </div>
                  {decision === "adjusted" ? (
                    <div className="mt-3 grid gap-3 rounded-[12px] border border-border/70 bg-secondary/25 p-3 sm:grid-cols-2">
                      <label className="grid gap-1.5 text-xs font-semibold">
                        调整为
                        <select
                          className="h-10 rounded-[9px] border border-input bg-background px-2 text-sm"
                          value={replacementActionType}
                          onChange={(event) =>
                            setReplacementActionType(
                              event.target.value as ModerationActionType,
                            )
                          }
                        >
                          {selected.allowedAdjustments.map((action) => (
                            <option key={action} value={action}>
                              {moderationActionLabels[action]}
                            </option>
                          ))}
                        </select>
                      </label>
                      {replacementActionType === selected.action.actionType ? (
                        <CampusDateTimeField
                          label="新到期时间"
                          value={replacementExpiresAt}
                          wrapperClassName="text-xs"
                          description="按北京时间生效，只能缩短原处置期限。"
                          onValueChange={setReplacementExpiresAt}
                        />
                      ) : null}
                      <p className="text-xs leading-5 text-muted-foreground sm:col-span-2">
                        只能缩短期限或降低处罚等级，不能借复核加重处置。
                      </p>
                    </div>
                  ) : null}
                  <Textarea value={decisionNote} className="mt-3 min-h-28 rounded-[11px]" placeholder="填写用户可见的复核结论和判断依据" onChange={(event) => setDecisionNote(event.target.value)} />
                  <Button
                    type="button"
                    className="mt-3"
                    disabled={
                      decide.isPending ||
                      (decision === "adjusted" &&
                        (!replacementActionType ||
                          (replacementActionType === selected.action.actionType &&
                            !replacementExpiresAt)))
                    }
                    onClick={() => decide.mutate()}
                  >
                    {decide.isPending ? "保存中..." : "保存复核结果"}
                  </Button>
                </div>
              ) : selected.decisionNote ? <p className="mt-5 rounded-[12px] bg-primary/8 p-4 text-sm leading-6">复核结论：{selected.decisionNote}</p> : null}
            </div>
          ) : <p className="flex min-h-72 items-center justify-center text-sm text-muted-foreground">选择一项申诉查看详情</p>}
        </section>
      </div>
    </div>
  );
}

function AuditPanel() {
  const [search, setSearch] = useState("");
  const [queryText, setQueryText] = useState("");
  const [auditDays, setAuditDays] = useState("7");
  const [eventTypeInput, setEventTypeInput] = useState("");
  const [eventTypeFilter, setEventTypeFilter] = useState("");
  const [entityTypeFilter, setEntityTypeFilter] = useState("all");
  const query = useInfiniteQuery({
    queryKey: ["admin", "audit", queryText, auditDays, eventTypeFilter, entityTypeFilter],
    queryFn: ({ pageParam }) =>
      apiRequest<AuditListResponse>(
        `/api/admin/audit?q=${encodeURIComponent(queryText)}&days=${auditDays}&eventType=${encodeURIComponent(eventTypeFilter)}&entityType=${entityTypeFilter === "all" ? "" : entityTypeFilter}&limit=${ADMIN_LIST_UI_PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: 1,
  });
  const auditItems = useMemo(
    () => flattenAdminListPages(query.data?.pages, (item) => item.id),
    [query.data?.pages],
  );
  return (
    <div className="mx-auto max-w-[1080px]">
      <PageHeading title="审计记录" subtitle="该记录只读，管理界面不能修改或删除治理操作历史。" />
      <form
        className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_150px_150px_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          setQueryText(search.trim());
          setEventTypeFilter(eventTypeInput.trim());
        }}
      >
        <Input
          value={search}
          aria-label="搜索审计记录"
          placeholder="搜索事件、对象、操作人或备注"
          onChange={(event) => setSearch(event.target.value)}
        />
        <select aria-label="审计时间范围" value={auditDays} className="min-h-10 rounded-[10px] border border-input bg-card px-3 text-sm" onChange={(event) => setAuditDays(event.target.value)}>
          <option value="1">近 24 小时</option>
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
          <option value="0">全部时间</option>
        </select>
        <select aria-label="按对象类型精确筛选" value={entityTypeFilter} className="min-h-10 rounded-[10px] border border-input bg-card px-3 text-sm" onChange={(event) => setEntityTypeFilter(event.target.value)}>
          <option value="all">全部对象</option>
          <option value="post">帖子</option>
          <option value="comment">评论</option>
          <option value="user">用户</option>
          <option value="circle">圈子</option>
          <option value="organization">组织</option>
          <option value="announcement">公告</option>
          <option value="feedback">反馈</option>
          <option value="badge">徽章</option>
          <option value="identity_claim">身份认证</option>
          <option value="verification">学生认证</option>
          <option value="feature_flag">功能开关</option>
          <option value="staff_account">后台账号</option>
          <option value="role">角色</option>
          <option value="session">会话</option>
          <option value="email">邮件</option>
        </select>
        <Input
          value={eventTypeInput}
          aria-label="按事件类型精确筛选"
          placeholder="精确事件名（可选）"
          className="min-h-10"
          onChange={(event) => setEventTypeInput(event.target.value)}
        />
        <Button type="submit" variant="outline">
          <Search className="size-4" />
          搜索
        </Button>
      </form>
      <section className="mt-5 divide-y divide-border/60 overflow-hidden rounded-[16px] border border-border bg-card">
        {query.isLoading ? (
          <LoaderCircle className="mx-auto my-16 size-6 animate-spin text-primary" />
        ) : query.isError && !query.data ? (
          <div className="p-8 text-center">
            <p className="text-sm text-destructive">审计记录加载失败。</p>
            <Button
              type="button"
              variant="outline"
              className="mt-3"
              onClick={() => void query.refetch()}
            >
              重试
            </Button>
          </div>
        ) : auditItems.length ? (
          <>
            <div className="divide-y divide-border/60">
              {auditItems.map((item) => (
                <article
                  key={item.id}
                  className="grid gap-2 p-4 sm:grid-cols-[180px_minmax(0,1fr)_160px] sm:items-center"
                >
                  <div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {item.eventType}
                    </p>
                    <p className="mt-1 text-xs">{item.actorName}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {item.entityType} · {item.entityId}
                    </p>
                    {item.note ? (
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {item.note}
                      </p>
                    ) : null}
                    {item.result ? <p className="mt-1 text-[11px] font-semibold text-primary">结果：{item.result}</p> : null}
                  </div>
                  <time className="text-xs text-muted-foreground sm:text-right">
                    {new Date(item.createdAt).toLocaleString("zh-CN")}
                  </time>
                </article>
              ))}
            </div>
            <AdminListPagination
              total={auditItems.length}
              hasMore={Boolean(query.hasNextPage)}
              isLoadingMore={query.isFetchingNextPage}
              isLoadMoreError={query.isFetchNextPageError}
              onLoadMore={() => {
                if (!query.hasNextPage || query.isFetchingNextPage) return;
                void query.fetchNextPage();
              }}
              onRetry={() => void query.fetchNextPage()}
            />
          </>
        ) : (
          <p className="p-8 text-center text-sm text-muted-foreground">
            暂无审计记录
          </p>
        )}
      </section>
    </div>
  );
}

function errorMessage(error: unknown) {
  return error instanceof ApiClientError ? error.message : "操作失败，请刷新后重试。";
}
