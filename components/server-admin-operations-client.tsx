"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Activity,
  BadgeCheck,
  BadgeDollarSign,
  CheckCircle2,
  CircleDot,
  ExternalLink,
  FileCheck2,
  Flag,
  LayoutDashboard,
  Megaphone,
  PackageOpen,
  Plus,
  Search,
  ShieldAlert,
  ShieldMinus,
  Trash2,
  Undo2,
  UserCog,
  Users,
} from "lucide-react";

import {
  AdminPageHeader,
  AdminSplitView,
  AdminStatusNotice,
} from "@/components/admin-shell";
import { AdminListPagination } from "@/components/admin-list-pagination";
import { adminToast, AdminTableEmpty } from "@/components/admin-polish";
import { CircleAvatar } from "@/components/circle-avatar";
import { AdminUserWorkspace } from "@/components/admin-user-workspace";
import { AdminModerationReviewContext } from "@/components/admin-moderation-review-context";
import { ServerAdminPlatformRuntimeClient } from "@/components/server-admin-platform-runtime-client";
import { ServerAdminCircuitBreakersClient } from "@/components/server-admin-circuit-breakers-client";
import { ServerAdminSystemStatusClient } from "@/components/server-admin-system-status-client";
import { ServerAdminCampusPlacesClient } from "@/components/server-admin-campus-places-client";
import { ServerAdminDiscoveryOperations } from "@/components/server-admin-discovery-operations";
import { Button } from "@/components/ui/button";
import {
  CampusDateField,
  CampusDateTimeField,
} from "@/components/ui/campus-date-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MockDialog } from "@/components/mock-dialog";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  ADMIN_LIST_UI_PAGE_SIZE,
  flattenAdminListPages,
} from "@/lib/admin-pagination";
import {
  campusAccessStatusLabel,
  identityClaimStatusLabel,
  identityClaimTypeLabel,
  type AdminOperationDetailViewModel,
  type AdminOperationItemViewModel,
  type AdminSection,
} from "@/lib/management";
import {
  MODERATION_REASON_CODES,
  moderationActionLabels,
  moderationReasonLabels,
  type ModerationReasonCode,
  type ModerationActionType,
} from "@/lib/moderation";
import type {
  PlatformFeatureFlagViewModel,
  PlatformFeatureGroup,
  PlatformFeatureRolloutStatus,
} from "@/lib/platform-features";
import { PLATFORM_FEATURE_GROUPS } from "@/lib/platform-features";
import {
  AD_PLACEMENTS,
  type AdPlacement,
} from "@/lib/advertising";
import type { PlatformRuntimeAdminResponse } from "@/lib/platform-runtime";
import { platformRuntimeQueryKey } from "@/components/platform-runtime-provider";
import { MockSheet } from "@/components/mock-sheet";
import {
  campusDateInputToIso,
  shanghaiLocalInputToIso,
} from "@/lib/campus-time";
import { cn, formatRelativeTime } from "@/lib/utils";

type OperationsResponse = {
  section: string;
  items: AdminOperationItemViewModel[];
  nextCursor: string | null;
};

type TestCleanupImpact = {
  userId: string;
  label: string;
  counts: Record<string, number>;
  blockers: Array<{ key: string; label: string; count: number }>;
};

type TestCleanupDryRun = {
  action: "dry_run";
  impacts: TestCleanupImpact[];
  historicalBackupNotice: string;
};

function errorMessage(error: unknown) {
  return error instanceof ApiClientError
    ? error.message
    : "操作失败，请刷新后重试。";
}

const sectionContent: Partial<
  Record<
    AdminSection,
    {
      eyebrow: string;
      title: string;
      description: string;
      status: string;
      icon: typeof Users;
    }
  >
> = {
  content: {
    eyebrow: "内容治理",
    title: "内容审核",
    description: "优先处理已展示的中风险线索、用户举报与系统标记；正常内容只在主动检索时出现。",
    status: "中风险内容已即时发布，但不会进入搜索和推荐；治理结论会同步前台、通知与成长记录。",
    icon: FileCheck2,
  },
  users: {
    eyebrow: "账号治理",
    title: "用户管理",
    description: "按账号状态检索用户，查看有效限制、身份、公开徽章与治理摘要。",
    status: "高风险账号操作继续通过治理案件执行，不允许无依据直接改状态。",
    icon: Users,
  },
  circles: {
    eyebrow: "社区治理",
    title: "圈子管理",
    description: "查看普通圈子的公开状态、负责人和治理风险；圈内日常管理留在管理模式。",
    status: "平台侧只处理冻结和严重违规，避免取代圈主的日常管理。",
    icon: CircleDot,
  },
  commerce: {
    eyebrow: "商业化基础",
    title: "商品与会员",
    description: "商品、测试订单、订阅与权益事实将在功能开关关闭时继续保持不可购买。",
    status: "正式支付默认关闭；仅明确授权的验收流程可使用测试通道。",
    icon: PackageOpen,
  },
  ads: {
    eyebrow: "商业化基础",
    title: "广告与推广",
    description: "广告素材审核、投放范围和自然推荐严格分离。",
    status: "广告和付费推广默认关闭，不读取私聊、认证材料或处罚记录定向。",
    icon: BadgeDollarSign,
  },
  notifications: {
    eyebrow: "平台运营",
    title: "通知与公告",
    description: "管理不可静音的安全通知与平台公告，外部通知 Provider 默认关闭。",
    status: "当前仅展示站内通知能力，未配置的短信和邮件不会伪造发送成功。",
    icon: Megaphone,
  },
  flags: {
    eyebrow: "平台运行",
    title: "运营总控",
    description: "处理全站维护、只读保护与业务模块开关，并保留管理员恢复通道。",
    status: "高风险平台状态修改必须填写原因、二次确认并写入审计。",
    icon: Flag,
  },
  system: {
    eyebrow: "运行状态",
    title: "系统状态",
    description: "检查数据库、后台能力和关键 Provider 的可用状态。",
    status: "不展示连接串、密钥或用户隐私数据。",
    icon: Activity,
  },
};

function OperationsFrame({
  section,
  children,
}: {
  section: AdminSection;
  children: React.ReactNode;
}) {
  const content = sectionContent[section]!;
  return (
    <main className="min-w-0 px-4 pb-16 pt-5 sm:px-6 lg:px-8 lg:pt-7">
      <div className="mx-auto max-w-[1120px]">
        <AdminPageHeader
          eyebrow={content.eyebrow}
          title={content.title}
          description={content.description}
        />
        {children}
      </div>
    </main>
  );
}

const FEATURE_GROUP_ICONS: Record<PlatformFeatureGroup, typeof LayoutDashboard> = {
  product: CircleDot,
  structure: LayoutDashboard,
  commerce: BadgeDollarSign,
  operations: Activity,
};

function FeatureFlagsPanel() {
  const queryClient = useQueryClient();
  const [selected, setSelected] =
    useState<PlatformFeatureFlagViewModel | null>(null);
  const [targetStatus, setTargetStatus] =
    useState<PlatformFeatureRolloutStatus | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["admin", "feature-flags"],
    queryFn: () =>
      apiRequest<{ items: PlatformFeatureFlagViewModel[] }>(
        "/api/admin/feature-flags",
      ),
  });
  const update = useMutation({
    mutationFn: ({
      item,
      rolloutStatus,
    }: {
      item: PlatformFeatureFlagViewModel;
      rolloutStatus: PlatformFeatureRolloutStatus;
    }) =>
      apiRequest<{ items: PlatformFeatureFlagViewModel[] }>(
        "/api/admin/feature-flags",
        {
          method: "PATCH",
          body: JSON.stringify({
            key: item.key,
            rolloutStatus,
            reason: reason.trim(),
            idempotencyKey: crypto.randomUUID(),
          }),
        },
      ),
    onSuccess: async (_, { item, rolloutStatus }) => {
      setNotice(`${item.label}已切换为 ${rolloutStatus}，审计记录已保存。`);
      setSelected(null);
      setTargetStatus(null);
      setReason("");
      await queryClient.invalidateQueries({
        queryKey: ["admin", "feature-flags"],
      });
    },
    onError: (error) => {
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "功能开关更新失败。",
      );
    },
  });
  const itemsByKey = new Map(
    (query.data?.items ?? []).map((item) => [item.key, item]),
  );

  function renderToggle(item: PlatformFeatureFlagViewModel) {
    return (
      <div
        key={item.key}
        className="flex min-h-20 items-center gap-4 px-4 py-3"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <strong className="text-sm">{item.label}</strong>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                item.riskLevel === "high"
                  ? "bg-destructive/10 text-destructive"
                  : item.riskLevel === "medium"
                    ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "bg-secondary text-muted-foreground",
              )}
            >
              {item.riskLevel === "high"
                ? "高风险"
                : item.riskLevel === "medium"
                  ? "中风险"
                  : "低风险"}
            </span>
            {item.lastReason ? (
              <span className="text-[10px] text-muted-foreground/80">
                上次：{item.lastReason}
              </span>
            ) : null}
          </span>
          <span className="mt-1 block text-xs leading-5 text-muted-foreground">
            {item.description}
          </span>
        </span>
        <div
          className="grid shrink-0 grid-cols-3 rounded-[11px] border border-border bg-secondary/55 p-1"
          role="radiogroup"
          aria-label={`${item.label}开放范围`}
        >
          {(["OFF", "BETA", "PUBLIC"] as const).map((status) => (
            <button
              key={status}
              type="button"
              role="radio"
              aria-checked={item.rolloutStatus === status}
              disabled={item.rolloutStatus === status}
              onClick={() => {
                setSelected(item);
                setTargetStatus(status);
                setNotice("");
              }}
              className={cn(
                "min-h-9 rounded-[8px] px-2 text-[10px] font-bold transition",
                item.rolloutStatus === status
                  ? "bg-card text-primary shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {status === "OFF" ? "关闭" : status === "BETA" ? "测试" : "公开"}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      {query.isLoading ? (
        <section className="mt-6 overflow-hidden rounded-[16px] border border-border/70 bg-card">
          <div className="space-y-3 p-4">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="h-16 animate-pulse rounded-[12px] bg-secondary/70"
              />
            ))}
          </div>
        </section>
      ) : (
        <div className="mt-6 grid gap-5">
          {PLATFORM_FEATURE_GROUPS.map((group) => {
            const groupItems = group.keys
              .map((key) => itemsByKey.get(key))
              .filter((item): item is PlatformFeatureFlagViewModel => Boolean(item));
            if (!groupItems.length) return null;
            const Icon = FEATURE_GROUP_ICONS[group.id];
            const publicCount = groupItems.filter(
              (item) => item.rolloutStatus === "PUBLIC",
            ).length;
            const betaCount = groupItems.filter(
              (item) => item.rolloutStatus === "BETA",
            ).length;
            return (
              <section
                key={group.id}
                className="overflow-hidden rounded-[16px] border border-border/70 bg-card"
              >
                <div className="flex items-start gap-3 border-b border-border/60 px-4 py-3.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary">
                    <Icon className="size-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{group.label}</h2>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {publicCount} 公开 · {betaCount} 测试 · {groupItems.length - publicCount - betaCount} 关闭
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      {group.description}
                    </p>
                  </div>
                </div>
                <div className="divide-y divide-border/60">
                  {groupItems.map(renderToggle)}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {notice ? (
        <p
          role="status"
          className="mt-3 rounded-[12px] bg-primary/10 px-3 py-2 text-sm text-primary"
        >
          {notice}
        </p>
      ) : null}
      <MockDialog
        open={Boolean(selected)}
        onClose={() => {
          setSelected(null);
          setTargetStatus(null);
          setReason("");
        }}
        title={selected && targetStatus ? `${selected.label} → ${targetStatus}` : ""}
        description="公开会向所有用户显示入口；测试仅保留受控直达；关闭会同时阻止服务端新写入。"
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSelected(null);
                setTargetStatus(null);
                setReason("");
              }}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={
                !selected ||
                !targetStatus ||
                reason.trim().length < 8 ||
                update.isPending
              }
              onClick={() =>
                selected &&
                targetStatus &&
                update.mutate({ item: selected, rolloutStatus: targetStatus })
              }
            >
              确认变更
            </Button>
          </>
        }
      >
        <label className="block text-sm font-medium">
          变更原因
          <Input
            className="mt-2"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="至少 8 个字，将写入审计日志"
          />
        </label>
        {selected?.riskLevel === "high" ? (
          <p className="mt-4 rounded-[12px] border border-destructive/20 bg-destructive/5 p-3 text-xs leading-5 text-muted-foreground">
            此开关会影响付费、推广或用户权益。确认后立即生效，并写入不可删除的后台审计记录。
          </p>
        ) : null}
      </MockDialog>
    </>
  );
}

type CommerceAdminResponse = {
  products: Array<{
    code: string;
    name: string;
    kind: string;
    active: boolean;
    requiresVerifiedOrganization: boolean;
  }>;
  orders: Array<{
    id: string;
    status: string;
    amountMinor: number;
    currency: string;
    provider: string;
    createdAt: string;
  }>;
  subscriptions: Array<{
    id: string;
    status: string;
    organizationId: string | null;
    currentPeriodEnd: string;
  }>;
  mode: {
    realPayment: boolean;
    personalPremium: boolean;
    mockPaymentAvailable: boolean;
  };
};

const commerceOrderStatusLabels: Record<string, string> = {
  draft: "草稿",
  pending: "待支付",
  paid: "已支付",
  cancelled: "已取消",
  refunded: "已退款",
  expired: "已过期",
};

function CommercePanel() {
  const query = useQuery({
    queryKey: ["admin", "commerce"],
    queryFn: () =>
      apiRequest<CommerceAdminResponse>("/api/admin/commerce"),
  });
  const data = query.data;
  return (
    <>
      <section className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          {
            label: "真实支付",
            value: data?.mode.realPayment ? "已开启" : "未开启",
          },
          {
            label: "个人会员",
            value: data?.mode.personalPremium ? "已开启" : "未开放",
          },
          {
            label: "推广购买",
            value: "独立开关",
          },
        ].map((item) => (
          <article
            key={item.label}
            className="rounded-[16px] border border-border/70 bg-card p-4"
          >
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <strong className="mt-2 block text-lg">{item.value}</strong>
          </article>
        ))}
      </section>
      <section className="mt-6 overflow-hidden rounded-[16px] border border-border/70 bg-card">
        <div className="border-b border-border/60 px-4 py-3">
          <h2 className="font-semibold">商品目录</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            商品定义与真实认证、工作人员角色完全分离。
          </p>
        </div>
        {query.isLoading ? (
          <div className="h-40 animate-pulse bg-secondary/40" />
        ) : data?.products.length ? (
          <div className="divide-y divide-border/60">
            {data.products.map((item) => (
              <div
                key={item.code}
                className="flex items-center gap-3 px-4 py-3"
              >
                <PackageOpen className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-sm">{item.name}</strong>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {item.code}
                    {item.requiresVerifiedOrganization ? " · 需已认证组织" : ""}
                  </span>
                </span>
                <span className="rounded-full bg-secondary px-2 py-1 text-[11px] text-muted-foreground">
                  {item.active ? "可售" : "未开放"}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="p-6 text-sm text-muted-foreground">暂无商品定义。</p>
        )}
      </section>
      <section className="mt-6 overflow-hidden rounded-[16px] border border-border/70 bg-card">
        <div className="border-b border-border/60 px-4 py-3">
          <h2 className="font-semibold">最近订单</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            测试支付会明确标记，不代表真实扣款。
          </p>
        </div>
        {data?.orders.length ? (
          <div className="divide-y divide-border/60">
            {data.orders.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 px-4 py-3 text-sm"
              >
                <span className="min-w-0 flex-1">
                  <strong>{item.id.slice(0, 8)}</strong>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {item.provider === "mock" ? "测试支付" : item.provider}
                  </span>
                </span>
                <span className="tabular-nums">
                  ¥{(item.amountMinor / 100).toFixed(2)}
                </span>
                <span className="rounded-full bg-secondary px-2 py-1 text-[11px]">
                  {commerceOrderStatusLabels[item.status] ?? item.status}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="p-6 text-sm text-muted-foreground">
            尚无订单，当前不会生成演示订单。
          </p>
        )}
      </section>
    </>
  );
}

type AdsAdminResponse = {
  enabled: boolean;
  paidPromotionEnabled: boolean;
  selfServeEnabled: boolean;
  items: Array<{
    id: string;
    name: string;
    status: string;
    budgetMinor: number;
    spentMinor: number;
    metrics: Record<string, number>;
    createdAt: string;
    startsAt: string | null;
    endsAt: string | null;
    placement: AdPlacement;
    title: string;
    body: string;
    disclosureLabel: string;
    reviewNote: string;
    source: "post_promotion" | "legacy_campaign";
    promotion: null | {
      orderId: string;
      requestedImpressions: number;
      deliveredImpressions: number;
      reservedImpressions: number;
    };
  }>;
};

const AD_STATUS_LABELS: Record<string, string> = {
  draft: "草稿",
  pending_review: "待审核",
  approved: "已审核",
  active: "投放中",
  paused: "已暂停",
  ended: "已下线",
  rejected: "已驳回",
};

const AD_STATUS_TONE: Record<string, string> = {
  draft: "bg-secondary text-muted-foreground",
  pending_review: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  approved: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
  active: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  paused: "bg-secondary text-muted-foreground",
  ended: "bg-secondary text-muted-foreground",
  rejected: "bg-destructive/10 text-destructive",
};

const AD_PLACEMENT_LABELS: Record<AdPlacement, string> = {
  feed: "首页 Feed",
  search: "搜索结果",
  circle: "圈子详情",
  activity: "活动页",
  market: "二手市场",
};

type AdStatusTransition = {
  status: "draft" | "pending_review" | "approved" | "active" | "paused" | "ended" | "rejected";
  label: string;
  tone: "default" | "outline" | "destructive";
  requireReasonMin: number;
};

const AD_TRANSITIONS: Record<string, AdStatusTransition[]> = {
  draft: [
    { status: "pending_review", label: "提交审核", tone: "default", requireReasonMin: 8 },
    { status: "ended", label: "直接下线", tone: "outline", requireReasonMin: 8 },
  ],
  pending_review: [
    { status: "approved", label: "通过审核", tone: "default", requireReasonMin: 8 },
    { status: "rejected", label: "驳回", tone: "destructive", requireReasonMin: 10 },
  ],
  approved: [
    { status: "active", label: "开始投放", tone: "default", requireReasonMin: 8 },
    { status: "rejected", label: "撤回并驳回", tone: "destructive", requireReasonMin: 10 },
  ],
  active: [
    { status: "paused", label: "暂停", tone: "outline", requireReasonMin: 8 },
    { status: "ended", label: "下线", tone: "outline", requireReasonMin: 8 },
  ],
  paused: [
    { status: "active", label: "恢复投放", tone: "default", requireReasonMin: 8 },
    { status: "ended", label: "下线", tone: "outline", requireReasonMin: 8 },
  ],
  ended: [],
  rejected: [],
};

type CreateAdDraft = {
  name: string;
  title: string;
  body: string;
  placement: AdPlacement;
  budgetMinor: number;
  startsAt: string;
  endsAt: string;
};

const PLACEMENT_OPTIONS: readonly AdPlacement[] = AD_PLACEMENTS;

function AdvertisingPanel() {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState<CreateAdDraft>({
    name: "",
    title: "",
    body: "",
    placement: "feed",
    budgetMinor: 0,
    startsAt: "",
    endsAt: "",
  });
  const [transitionTarget, setTransitionTarget] = useState<{
    campaignId: string;
    campaignName: string;
    transition: AdStatusTransition;
  } | null>(null);
  const [transitionReason, setTransitionReason] = useState("");
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["admin", "ads"],
    queryFn: () => apiRequest<AdsAdminResponse>("/api/admin/ads"),
  });
  const create = useMutation({
    mutationFn: () => {
      const startsAtIso = draft.startsAt
        ? shanghaiLocalInputToIso(draft.startsAt)
        : null;
      const endsAtIso = draft.endsAt
        ? shanghaiLocalInputToIso(draft.endsAt)
        : null;
      if (
        (draft.startsAt && !startsAtIso) ||
        (draft.endsAt && !endsAtIso)
      ) {
        throw new Error("投放时间无效，请按北京时间重新选择。");
      }
      const payload: Record<string, unknown> = {
        name: draft.name.trim(),
        title: draft.title.trim(),
        body: draft.body.trim(),
        placement: draft.placement,
        budgetMinor: Math.max(0, Math.round(draft.budgetMinor)),
        startsAt: startsAtIso,
        endsAt: endsAtIso,
      };
      return apiRequest("/api/admin/ads", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      setNotice("广告草稿已创建，可在列表中提交审核。");
      setCreateOpen(false);
      setDraft({
        name: "",
        title: "",
        body: "",
        placement: "feed",
        budgetMinor: 0,
        startsAt: "",
        endsAt: "",
      });
      await queryClient.invalidateQueries({ queryKey: ["admin", "ads"] });
    },
    onError: (error) => {
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "创建广告失败，请重试。",
      );
    },
  });
  const transition = useMutation({
    mutationFn: () => {
      if (!transitionTarget) throw new Error("transition_target_required");
      return apiRequest<AdsAdminResponse>("/api/admin/ads", {
        method: "PATCH",
        body: JSON.stringify({
          campaignId: transitionTarget.campaignId,
          status: transitionTarget.transition.status,
          reason: transitionReason.trim(),
        }),
      });
    },
    onSuccess: async (data) => {
      queryClient.setQueryData(["admin", "ads"], data);
      setNotice("广告状态已更新，审计记录已保存。");
      setTransitionTarget(null);
      setTransitionReason("");
    },
    onError: (error) => {
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "状态更新失败，请重试。",
      );
    },
  });
  const data = query.data;
  const featureGate = data?.enabled
    ? { label: "广告展示已开启", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" }
    : { label: "广告展示已关闭", tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" };

  return (
    <>
      {notice ? (
        <p
          role="status"
          className="mt-3 rounded-[12px] bg-primary/10 px-3 py-2 text-sm text-primary"
        >
          {notice}
        </p>
      ) : null}
      <section className="mt-6 rounded-[16px] border border-border/70 bg-card p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-full px-3 py-1.5 text-xs font-semibold", featureGate.tone)}>
            {featureGate.label}
          </span>
          <span className="rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-muted-foreground">
            付费推广 · {data?.paidPromotionEnabled ? "已开启" : "关闭"}
          </span>
          <span className="rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-muted-foreground">
            自助投放 · {data?.selfServeEnabled ? "已开启" : "关闭"}
          </span>
        </div>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          推广与自然推荐分开计算，不使用私聊、认证材料或处罚记录定向。广告展示总开关在「运营总控」的「商业化」分组中。
        </p>
      </section>

      <section className="mt-6 overflow-hidden rounded-[16px] border border-border/70 bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b border-border/60 px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">帖子推广审核</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              用户从已有帖子发起，经过待审核 → 已批准 → 投放中 → 暂停 / 完成。所有变更都写入审计日志。
            </p>
          </div>
          <span className="rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-muted-foreground">仅审核已有帖子</span>
        </div>
        {query.isLoading ? (
          <div className="h-40 animate-pulse bg-secondary/40" />
        ) : data?.items.length ? (
          <div className="divide-y divide-border/60">
            {data.items.map((item) => {
              const transitions = AD_TRANSITIONS[item.status] ?? [];
              return (
                <article key={item.id} className="px-4 py-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary">
                      <BadgeDollarSign className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold">{item.name}</h3>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                            AD_STATUS_TONE[item.status] ?? "bg-secondary text-muted-foreground",
                          )}
                        >
                          {AD_STATUS_LABELS[item.status] ?? item.status}
                        </span>
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {AD_PLACEMENT_LABELS[item.placement] ?? item.placement}
                        </span>
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          {item.source === "post_promotion" ? "帖子推广" : "历史活动"}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-medium text-foreground/90">
                        {item.title}
                      </p>
                      {item.body ? (
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-muted-foreground">
                          {item.body}
                        </p>
                      ) : null}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        {item.promotion ? <span>有效展示 {item.promotion.deliveredImpressions} / {item.promotion.requestedImpressions}</span> : <><span>历史预算 ¥{(item.budgetMinor / 100).toFixed(2)}</span><span>历史花费 ¥{(item.spentMinor / 100).toFixed(2)}</span></>}
                        <span>曝光 {item.metrics.impression ?? 0}</span>
                        <span>点击 {item.metrics.click ?? 0}</span>
                        <span>隐藏 {item.metrics.hide ?? 0}</span>
                        {item.startsAt ? (
                          <span>开始 {new Date(item.startsAt).toLocaleDateString("zh-CN")}</span>
                        ) : null}
                        {item.endsAt ? (
                          <span>结束 {new Date(item.endsAt).toLocaleDateString("zh-CN")}</span>
                        ) : null}
                      </div>
                      {item.reviewNote ? (
                        <p className="mt-1.5 rounded-[8px] bg-secondary/45 px-2 py-1 text-[11px] text-muted-foreground">
                          审核备注：{item.reviewNote}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {transitions.length ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {transitions.map((transitionOption) => (
                        <Button
                          key={`${item.id}-${transitionOption.status}`}
                          type="button"
                          size="sm"
                          variant={transitionOption.tone === "destructive" ? "destructive" : transitionOption.tone === "outline" ? "outline" : "default"}
                          disabled={transition.isPending}
                          onClick={() => {
                            setTransitionTarget({
                              campaignId: item.id,
                              campaignName: item.name,
                              transition: transitionOption,
                            });
                            setTransitionReason("");
                            setNotice("");
                          }}
                        >
                          {transitionOption.label}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="px-4 py-10 text-center">
            <p className="text-sm text-muted-foreground">
              当前没有广告活动。点击右上角「新建广告」创建草稿。
            </p>
          </div>
        )}
      </section>

      <MockSheet
        open={createOpen}
        title="新建广告草稿"
        description="创建后默认为草稿状态，需提交审核并通过后才能开始投放。"
        surface="solid"
        onClose={() => {
          if (!create.isPending) setCreateOpen(false);
        }}
        footer={
          <Button
            type="button"
            className="w-full"
            disabled={
              create.isPending ||
              draft.name.trim().length < 2 ||
              draft.title.trim().length < 2
            }
            onClick={() => create.mutate()}
          >
            {create.isPending ? "创建中..." : "创建草稿"}
          </Button>
        }
      >
        <div className="grid gap-4">
          <label className="grid gap-1.5 text-sm font-semibold">
            活动名称
            <Input
              value={draft.name}
              maxLength={80}
              placeholder="如：开学季二手市场推广"
              onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            广告标题
            <Input
              value={draft.title}
              maxLength={80}
              placeholder="展示给用户的标题"
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            广告文案（可选）
            <Textarea
              value={draft.body}
              maxLength={300}
              className="min-h-20"
              placeholder="一句话描述，最多 300 字"
              onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            投放位置
            <select
              value={draft.placement}
              className="h-10 rounded-[10px] border border-input bg-card px-3 text-sm"
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  placement: event.target.value as AdPlacement,
                }))
              }
            >
              {PLACEMENT_OPTIONS.map((placement) => (
                <option key={placement} value={placement}>
                  {AD_PLACEMENT_LABELS[placement]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            预算（元）
            <Input
              type="number"
              min={0}
              step={0.01}
              value={draft.budgetMinor === 0 ? "" : (draft.budgetMinor / 100).toString()}
              placeholder="0.00"
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value)) {
                  setDraft((current) => ({
                    ...current,
                    budgetMinor: Math.max(0, Math.round(value * 100)),
                  }));
                }
              }}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <CampusDateTimeField
              label="开始时间（可选）"
              value={draft.startsAt}
              description="按北京时间开始投放；留空表示审核通过后手动开启。"
              onValueChange={(value) =>
                setDraft((current) => ({ ...current, startsAt: value }))
              }
            />
            <CampusDateTimeField
              label="结束时间（可选）"
              value={draft.endsAt}
              description="按北京时间停止投放；留空表示由运营手动结束。"
              onValueChange={(value) =>
                setDraft((current) => ({ ...current, endsAt: value }))
              }
            />
          </div>
          <p className="rounded-[12px] bg-secondary/45 px-3 py-2 text-[11px] leading-5 text-muted-foreground">
            广告素材会明确标注「推广」字样，不会伪装成自然内容。投放前请确认文案不涉及敏感类别。
          </p>
        </div>
      </MockSheet>

      <MockDialog
        open={Boolean(transitionTarget)}
        variant="confirm"
        title={transitionTarget ? `${transitionTarget.transition.label}：${transitionTarget.campaignName}` : ""}
        description="状态变更会写入不可变审计日志，请说明本次操作依据。"
        onClose={() => {
          if (!transition.isPending) {
            setTransitionTarget(null);
            setTransitionReason("");
          }
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={transition.isPending}
              onClick={() => {
                setTransitionTarget(null);
                setTransitionReason("");
              }}
            >
              取消
            </Button>
            <Button
              type="button"
              variant={transitionTarget?.transition.tone === "destructive" ? "destructive" : "default"}
              disabled={
                !transitionTarget ||
                transitionReason.trim().length < transitionTarget.transition.requireReasonMin ||
                transition.isPending
              }
              onClick={() => transition.mutate()}
            >
              {transition.isPending ? "处理中..." : "确认变更"}
            </Button>
          </>
        }
      >
        <Textarea
          value={transitionReason}
          className="min-h-24 rounded-[11px]"
          placeholder={`至少 ${transitionTarget?.transition.requireReasonMin ?? 8} 个字，说明变更依据`}
          onChange={(event) => setTransitionReason(event.target.value)}
        />
      </MockDialog>
    </>
  );
}

export function ServerAdminOperationsClient({
  section,
  canControlRuntime = false,
}: {
  section: AdminSection;
  canControlRuntime?: boolean;
}) {
  if (section === "flags") {
    return <FlagsOperationsClient canControlRuntime={canControlRuntime} />;
  }
  if (section === "commerce") {
    return (
      <OperationsFrame section={section}>
        <CommercePanel />
      </OperationsFrame>
    );
  }
  if (section === "ads") {
    return (
      <OperationsFrame section={section}>
        <AdvertisingPanel />
      </OperationsFrame>
    );
  }
  if (section === "system") {
    return <ServerAdminSystemStatusClient />;
  }
  return (
    <GenericOperationsClient section={section} isOwner={canControlRuntime} />
  );
}

function FlagsOperationsClient({
  canControlRuntime,
}: {
  canControlRuntime: boolean;
}) {
  const activePanel = useSearchParams().get("panel");
  const isDiscoveryPanel = ["search", "recommendation", "safety"].includes(
    activePanel ?? "",
  );

  return (
    <OperationsFrame section="flags">
      <div className="grid gap-8">
        <ServerAdminDiscoveryOperations activePanel={activePanel} />
        {!isDiscoveryPanel ? (
          <>
            {canControlRuntime ? <ServerAdminPlatformRuntimeClient /> : null}
            {canControlRuntime ? <ServerAdminCircuitBreakersClient /> : null}
            <section>
              <div className="mb-4">
                <h2 className="text-lg font-semibold">业务模块开关</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  这些开关控制具体模块，不等同于全站维护或只读状态。下方按「页面结构」「商业化」「运营基础」分组展示。
                </p>
              </div>
              <FeatureFlagsPanel />
            </section>
            <ServerAdminCampusPlacesClient />
          </>
        ) : null}
      </div>
    </OperationsFrame>
  );
}

const operationStatusLabels: Record<string, string> = {
  approved: "正常展示",
  pending: "历史待复核",
  rejected: "已驳回",
  hidden: "平台隐藏",
  platform_removed: "平台已移除",
  author_deleted: "作者已删除",
  restricted: "存在限制",
  frozen: "平台冻结",
  active: "正常",
  archived: "已关闭",
  suspended: "已暂停",
  revoked: "已撤销",
  healthy: "运行正常",
};

const operationTargetLabels: Record<string, string> = {
  post: "帖子",
  comment: "评论",
  user: "用户",
  circle: "圈子",
  organization: "组织",
  system: "系统",
};

function operationStatusLabel(item: AdminOperationItemViewModel) {
  if (item.targetType === "user" && item.status !== "restricted") {
    return campusAccessStatusLabel(item.status);
  }
  return operationStatusLabels[item.status] ?? "状态待确认";
}

function GenericOperationsClient({
  section,
  isOwner,
}: {
  section: AdminSection;
  isOwner: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [queryText, setQueryText] = useState(searchParams.get("q") ?? "");
  const [status, setStatus] = useState(searchParams.get("status") ?? (section === "content" ? "risk_medium" : "all"));
  const [targetType, setTargetType] = useState("all");
  const [accountState, setAccountState] = useState(searchParams.get("accountState") ?? "all");
  const [verification, setVerification] = useState(searchParams.get("verification") ?? "all");
  const [selectedKey, setSelectedKey] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<"revoke_sessions" | "growth_recalibrate" | null>(null);
  const [bulkReason, setBulkReason] = useState("");
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleanupReason, setCleanupReason] = useState("");
  const [cleanupConfirmed, setCleanupConfirmed] = useState(false);
  const [cleanupDryRun, setCleanupDryRun] = useState<TestCleanupDryRun | null>(null);
  const [notice, setNotice] = useState("");
  const [revokeAction, setRevokeAction] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [identityDialog, setIdentityDialog] = useState<
    | { action: "grant" }
    | {
        action: "revoke";
        claimId: string;
        label: string;
      }
    | null
  >(null);
  const [identityType, setIdentityType] = useState<
    "student" | "alumni" | "staff"
  >("student");
  const [identityReason, setIdentityReason] = useState("");
  const [identityExpiresAt, setIdentityExpiresAt] = useState("");
  const [reviewDialog, setReviewDialog] = useState<{
    decision: "approve" | "limit" | "remove";
    label: string;
  } | null>(null);
  const [reviewReasonCode, setReviewReasonCode] =
    useState<ModerationReasonCode>("other");
  const [reviewReason, setReviewReason] = useState("");
  const [selectedContentKeys, setSelectedContentKeys] = useState<string[]>([]);
  const [contentBulkDialog, setContentBulkDialog] = useState<{
    decision: "approve" | "limit" | "remove";
    label: string;
  } | null>(null);
  const [contentBulkReasonCode, setContentBulkReasonCode] =
    useState<ModerationReasonCode>("other");
  const [contentBulkReason, setContentBulkReason] = useState("");
  const [circleLifecycleDialog, setCircleLifecycleDialog] = useState<{
    action: "archive" | "restore";
    name: string;
  } | null>(null);
  const [circleLifecycleReason, setCircleLifecycleReason] = useState("");
  const deepLinkQuery = searchParams.get("q")?.trim() ?? "";
  const deepLinkTarget = searchParams.get("target")?.trim() ?? "";
  useEffect(() => {
    if (notice) adminToast(notice, /失败|错误|不能|拒绝|无法|不足/.test(notice) ? "danger" : "success");
  }, [notice]);
  const content = sectionContent[section]!;
  const Icon = content.icon;
  const dataSections = [
    "content",
    "users",
    "circles",
    "system",
  ] as const;
  const hasData = dataSections.includes(
    section as (typeof dataSections)[number],
  );
  const query = useInfiniteQuery({
    queryKey: [
      "admin",
      "operations",
      section,
      queryText,
      status,
      targetType,
      accountState,
      verification,
    ],
    queryFn: ({ pageParam }) =>
      apiRequest<OperationsResponse>(
        `/api/admin/operations?section=${section}&q=${encodeURIComponent(queryText)}&status=${status}&targetType=${targetType}&accountState=${accountState}&verification=${verification}&limit=${ADMIN_LIST_UI_PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    retry: 1,
    enabled: hasData,
  });
  const operationItems = useMemo(
    () =>
      flattenAdminListPages(
        query.data?.pages,
        (item) => `${item.targetType}:${item.id}`,
      ),
    [query.data?.pages],
  );
  useEffect(() => {
    const first = operationItems[0];
    if (!first) {
      setSelectedKey("");
      return;
    }
    if (
      !selectedKey ||
      !operationItems.some(
        (item) => `${item.targetType}:${item.id}` === selectedKey,
      )
    ) {
      setSelectedKey(`${first.targetType}:${first.id}`);
    }
  }, [operationItems, selectedKey]);
  useEffect(() => {
    setSelectedUserIds([]);
    setSelectedContentKeys([]);
  }, [section, queryText, status, targetType, accountState, verification]);

  // 切换后台模块（如“内容审核”→“用户管理”）时重置筛选条件。
  // 若不重置，content 的 status=risk_medium 会残留到 users 列表，
  // users 分支不认识该值，导致列表显示为空（“暂无数据”）。
  useEffect(() => {
    setSearch(searchParams.get("q") ?? "");
    setQueryText(searchParams.get("q") ?? "");
    setStatus(
      searchParams.get("status") ??
        (section === "content" ? "risk_medium" : "all"),
    );
    setTargetType("all");
    setAccountState(searchParams.get("accountState") ?? "all");
    setVerification(searchParams.get("verification") ?? "all");
    setSelectedKey("");
    setSelectedUserIds([]);
    setSelectedContentKeys([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  const selected =
    operationItems.find(
      (item) => `${item.targetType}:${item.id}` === selectedKey,
    ) ?? null;
  const detail = useQuery({
    queryKey: [
      "admin",
      "operation-detail",
      selected?.targetType,
      selected?.id,
    ],
    queryFn: () =>
      apiRequest<AdminOperationDetailViewModel>(
        `/api/admin/operations/${selected!.targetType}/${selected!.id}`,
      ),
    enabled: Boolean(selected && selected.targetType !== "system"),
  });
  const createCase = useMutation({
    mutationFn: (item: AdminOperationItemViewModel) =>
      apiRequest<{ id: string }>("/api/admin/moderation-cases", {
        method: "POST",
        body: JSON.stringify({
          targetType: item.targetType,
          targetId: item.id,
        }),
      }),
    onSuccess: (result) => {
      router.push(`/admin?section=cases&case=${result.id}`);
    },
    onError: (error) => {
      setNotice(
        error instanceof ApiClientError
          ? error.message
          : "创建治理案件失败，请稍后重试。",
      );
    },
  });
  const revoke = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/moderation-actions/${revokeAction?.id}/revoke`, {
        method: "POST",
        body: JSON.stringify({ reason: revokeReason }),
      }),
    onSuccess: async () => {
      setNotice("处置已撤销，对象状态已按当前有效处罚重新计算。");
      setRevokeAction(null);
      setRevokeReason("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "operations"] }),
        queryClient.invalidateQueries({
          queryKey: ["admin", "operation-detail"],
        }),
      ]);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const identityMutation = useMutation({
    mutationFn: () => {
      if (!selected || !identityDialog) {
        throw new Error("identity_target_required");
      }
      return apiRequest(
        `/api/admin/users/${selected.id}/identity`,
        {
          method: "POST",
          body: JSON.stringify(
            identityDialog.action === "grant"
              ? {
                  action: "grant",
                  type: identityType,
                  reason: identityReason,
                  expiresAt: identityExpiresAt
                    ? campusDateInputToIso(identityExpiresAt, "end")
                    : null,
                }
              : {
                  action: "revoke",
                  claimId: identityDialog.claimId,
                  reason: identityReason,
                },
          ),
        },
      );
    },
    onSuccess: async () => {
      setNotice(
        identityDialog?.action === "grant"
          ? "认证身份已授予，认证记录、徽章和审计均已更新。"
          : "认证身份已撤销，公开标识和相关徽章已重新计算。",
      );
      setIdentityDialog(null);
      setIdentityReason("");
      setIdentityExpiresAt("");
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["admin", "operation-detail"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["admin", "operations"],
        }),
      ]);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  useEffect(() => {
    if (deepLinkQuery) {
      setSearch(deepLinkQuery);
      setQueryText(deepLinkQuery);
    }
    if (deepLinkTarget) setSelectedKey(deepLinkTarget);
  }, [deepLinkQuery, deepLinkTarget]);
  const reviewMutation = useMutation({
    mutationFn: () => {
      if (!selected || !reviewDialog) throw new Error("review_target_required");
      return apiRequest(
        `/api/admin/operations/${selected.targetType}/${selected.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            decision: reviewDialog.decision,
            reasonCode: reviewReasonCode,
            reason: reviewReason,
            idempotencyKey: `content-review:${crypto.randomUUID()}`,
          }),
        },
      );
    },
    onSuccess: async () => {
      const completedDecision = reviewDialog?.decision;
      setNotice(
        completedDecision === "approve"
          ? "审核已通过，公开展示、搜索与推荐资格已同步。"
          : completedDecision === "limit"
            ? "内容已限制传播，用户通知、申诉入口与审计已生成。"
            : "内容已移除，用户通知、申诉入口与审计已生成。",
      );
      setReviewDialog(null);
      setReviewReason("");
      setReviewReasonCode("other");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "operations"] }),
        queryClient.invalidateQueries({
          queryKey: ["admin", "operation-detail"],
        }),
      ]);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const contentBulkMutation = useMutation({
    mutationFn: async () => {
      if (!contentBulkDialog) throw new Error("content_bulk_target_required");
      const targets = operationItems.filter(
        (item) =>
          (item.targetType === "post" || item.targetType === "comment") &&
          selectedContentKeys.includes(`${item.targetType}:${item.id}`),
      );
      let succeeded = 0;
      const failures: string[] = [];
      for (const item of targets) {
        try {
          await apiRequest(
            `/api/admin/operations/${item.targetType}/${item.id}`,
            {
              method: "PATCH",
              body: JSON.stringify({
                decision: contentBulkDialog.decision,
                reasonCode: contentBulkReasonCode,
                reason: contentBulkReason,
                idempotencyKey: `content-bulk-review:${crypto.randomUUID()}`,
              }),
            },
          );
          succeeded += 1;
        } catch {
          failures.push(item.title.slice(0, 16));
        }
      }
      return { succeeded, total: targets.length, failures };
    },
    onSuccess: async (result) => {
      setNotice(
        result.failures.length
          ? `批量审核完成：成功 ${result.succeeded}/${result.total}，失败 ${result.failures.length}（${result.failures.join("、")}），请单独重试失败项。`
          : `批量审核完成，${result.succeeded} 条内容已统一处理。`,
      );
      setContentBulkDialog(null);
      setContentBulkReason("");
      setContentBulkReasonCode("other");
      setSelectedContentKeys([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "operations"] }),
        queryClient.invalidateQueries({
          queryKey: ["admin", "operation-detail"],
        }),
      ]);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const circleLifecycleMutation = useMutation({
    mutationFn: () => {
      if (!selected || selected.targetType !== "circle" || !circleLifecycleDialog) {
        throw new Error("circle_lifecycle_target_required");
      }
      return apiRequest(`/api/admin/circles/${selected.id}/lifecycle`, {
        method: "POST",
        body: JSON.stringify({
          action: circleLifecycleDialog.action,
          reason: circleLifecycleReason,
          idempotencyKey: `admin-circle-${circleLifecycleDialog.action}:${crypto.randomUUID()}`,
        }),
      });
    },
    onSuccess: async () => {
      setNotice(
        circleLifecycleDialog?.action === "archive"
          ? "圈子已关闭；历史内容和群聊消息已保留，新的加入、发帖与分发已停止。"
          : "圈子已恢复；原审核状态和可见范围保持不变。",
      );
      setCircleLifecycleDialog(null);
      setCircleLifecycleReason("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "operations"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "operation-detail"] }),
      ]);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const bulkMutation = useMutation({
    mutationFn: () => {
      if (!bulkAction) throw new Error("bulk_action_required");
      return apiRequest<{ selectedCount: number; processedCount: number; skippedCount: number; action: string }>("/api/admin/users/bulk", {
        method: "POST",
        body: JSON.stringify({
          userIds: selectedUserIds,
          action: bulkAction,
          reason: bulkReason,
          idempotencyKey: `user-bulk:${crypto.randomUUID()}`,
        }),
      });
    },
    onSuccess: async (result) => {
      setNotice(`批量操作完成：已选择 ${result.selectedCount} 人，成功处理 ${result.processedCount} 人，跳过 ${result.skippedCount} 人。`);
      setBulkAction(null);
      setBulkReason("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "operations", "users"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "operation-detail"] }),
      ]);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const cleanupPreview = useMutation({
    mutationFn: () => apiRequest<TestCleanupDryRun>("/api/admin/users/test-cleanup", {
      method: "POST",
      body: JSON.stringify({ action: "dry_run", userIds: selectedUserIds }),
    }),
    onSuccess: (result) => {
      setCleanupDryRun(result);
      setCleanupOpen(true);
      setCleanupReason("");
      setCleanupConfirmed(false);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const cleanupPurge = useMutation({
    mutationFn: () => apiRequest<{ selectedCount: number; purgedCount: number; deletedMediaObjects: number; sessionsRemaining: number; mediaObjectsRemaining: number; liveDatabaseResidue: number; failedCount: number; historicalBackupNotice: string }>("/api/admin/users/test-cleanup", {
      method: "POST",
      body: JSON.stringify({
        action: "purge",
        userIds: cleanupDryRun?.impacts.map((item) => item.userId) ?? [],
        confirmed: cleanupConfirmed,
        reason: cleanupReason,
        idempotencyKey: `user-account-purge:${crypto.randomUUID()}`,
      }),
    }),
    onSuccess: async (result) => {
      setNotice(`账号删除：${result.purgedCount}/${result.selectedCount}；登录会话残留：${result.sessionsRemaining}；媒体残留：${result.mediaObjectsRemaining}；关键数据库残留：${result.liveDatabaseResidue}；失败：${result.failedCount}。`);
      setCleanupOpen(false);
      setCleanupDryRun(null);
      setSelectedUserIds([]);
      setSelectedKey("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "operations", "users"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "operation-detail"] }),
        queryClient.invalidateQueries({ queryKey: ["admin", "overview"] }),
      ]);
    },
    onError: (error) => setNotice(errorMessage(error)),
  });

  return (
    <main className="min-w-0 px-4 pb-16 pt-5 sm:px-6 lg:px-8 lg:pt-7">
      <div className="mx-auto max-w-[1240px]">
        <AdminPageHeader
          eyebrow={content.eyebrow}
          title={content.title}
          description={content.description}
        />
        {hasData ? (
          <>
            {section !== "system" ? (
              <form
                className={cn("mt-6 grid gap-2", section === "users" ? "sm:grid-cols-[minmax(220px,1fr)_145px_145px_145px_auto]" : "sm:grid-cols-[minmax(220px,1fr)_150px_150px_auto]")}
                onSubmit={(event) => {
                  event.preventDefault();
                  setQueryText(search.trim());
                  if (section === "users") {
                    const params = new URLSearchParams({ section, status, accountState, verification });
                    if (search.trim()) params.set("q", search.trim());
                    router.replace(`/admin?${params.toString()}`, { scroll: false });
                  }
                }}
              >
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="搜索名称、昵称或内容"
                  aria-label={`搜索${content.title}`}
                />
                {section === "content" ? (
                  <select
                    aria-label="内容类型"
                    value={targetType}
                    className="h-10 rounded-[10px] border border-input bg-card px-3 text-sm"
                    onChange={(event) => setTargetType(event.target.value)}
                  >
                    <option value="all">帖子与评论</option>
                    <option value="post">只看帖子</option>
                    <option value="comment">只看评论</option>
                  </select>
                ) : section === "users" ? (
                  <select aria-label="账号状态" value={accountState} className="h-10 rounded-[10px] border border-input bg-card px-3 text-sm" onChange={(event) => setAccountState(event.target.value)}><option value="all">全部账号状态</option><option value="active">正常账号</option><option value="pending_deletion">待注销</option><option value="deleted">已注销</option></select>
                ) : (
                  <span className="hidden sm:block" />
                )}
                {section === "users" ? (
                  <select aria-label="学生认证状态" value={verification} className="h-10 rounded-[10px] border border-input bg-card px-3 text-sm" onChange={(event) => setVerification(event.target.value)}><option value="all">全部认证状态</option><option value="approved">已认证</option><option value="pending">审核中/待补充</option><option value="unverified">未认证/已失效</option></select>
                ) : null}
                <select
                  aria-label="对象状态"
                  value={status}
                  className="h-10 rounded-[10px] border border-input bg-card px-3 text-sm"
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="all">
                    {section === "content" ? "全部内容（检索）" : "全部状态"}
                  </option>
                  {section === "content" ? (
                    <>
                      <option value="pending">历史待复核</option>
                      <option value="risk_high">高风险</option>
                      <option value="risk_medium">中风险线索（已展示）</option>
                      <option value="risk_low">低风险</option>
                      <option value="approved">正常展示</option>
                      <option value="hidden">平台隐藏</option>
                      <option value="platform_removed">平台已移除</option>
                      <option value="author_deleted">作者已删除</option>
                    </>
                  ) : null}
                  {section === "users" ? (
                    <option value="restricted">存在限制</option>
                  ) : null}
                  {section === "circles" ? (
                    <>
                      <option value="active">使用中</option>
                      <option value="archived">已关闭</option>
                      <option value="frozen">平台冻结</option>
                    </>
                  ) : null}
                </select>
                <Button type="submit" variant="outline">
                  <Search className="size-4" />
                  搜索
                </Button>
              </form>
            ) : null}
            <AdminStatusNotice className="mt-3">
              {notice}
            </AdminStatusNotice>
            {section === "users" && isOwner ? (
              <section className="mt-3 rounded-[14px] border border-border/70 bg-card px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-sm font-semibold">已选择 {selectedUserIds.length} 名用户</span>
                  <Button type="button" size="sm" variant="ghost" disabled={!operationItems.length} title={operationItems.length ? "选择当前页面已加载的用户" : "当前页面没有可选择的用户"} onClick={() => setSelectedUserIds(operationItems.map((item) => item.id))}>全选本页用户</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={!selectedUserIds.length} title={selectedUserIds.length ? "取消当前全部选择" : "当前没有已选择的用户"} onClick={() => setSelectedUserIds([])}>取消选择</Button>
                  <Button type="button" size="sm" variant="outline" disabled={!selectedUserIds.length} title="撤销所选用户当前登录会话，用户下次访问时需要重新登录。" onClick={() => { setBulkAction("revoke_sessions"); setBulkReason(""); }}>强制退出所选用户</Button>
                  <Button type="button" size="sm" variant="outline" disabled={!selectedUserIds.length} title="根据用户当前有效帖子、评论和成长贡献重新计算成长进度与徽章，不会删除用户内容。" onClick={() => { setBulkAction("growth_recalibrate"); setBulkReason(""); }}>重算所选用户成长数据</Button>
                  <Button type="button" size="sm" variant="destructive" disabled={!selectedUserIds.length || cleanupPreview.isPending} title="删除当前账号及其线上关联数据，并释放可重新注册的邮箱和用户名。此操作不是封禁。" onClick={() => cleanupPreview.mutate()}>{cleanupPreview.isPending ? "计算影响中…" : "永久删除所选账号"}</Button>
                </div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {selectedUserIds.length
                    ? "强制退出只撤销会话；成长重算不删除内容；永久删除会释放邮箱和用户名，且无法撤销。"
                    : "请先选择至少 1 名用户，才能执行会话、成长或永久删除操作。"}
                </p>
              </section>
            ) : null}
            {section === "content" ? (
              <section className="mt-3 rounded-[14px] border border-border/70 bg-card px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-auto text-sm font-semibold">已选择 {selectedContentKeys.length} 条内容</span>
                  <Button type="button" size="sm" variant="ghost" disabled={!operationItems.some((item) => item.targetType === "post" || item.targetType === "comment")} onClick={() => setSelectedContentKeys(operationItems.filter((item) => item.targetType === "post" || item.targetType === "comment").map((item) => `${item.targetType}:${item.id}`))}>全选本页</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={!selectedContentKeys.length} onClick={() => setSelectedContentKeys([])}>取消选择</Button>
                  <Button type="button" size="sm" variant="outline" disabled={!selectedContentKeys.length || contentBulkMutation.isPending} onClick={() => { setContentBulkDialog({ decision: "approve", label: "批量确认无风险" }); setContentBulkReasonCode("other"); setContentBulkReason(""); }}>批量确认无风险</Button>
                  <Button type="button" size="sm" variant="outline" disabled={!selectedContentKeys.length || contentBulkMutation.isPending} onClick={() => { setContentBulkDialog({ decision: "limit", label: "批量限制传播" }); setContentBulkReasonCode("other"); setContentBulkReason(""); }}>批量限制传播</Button>
                  <Button type="button" size="sm" variant="destructive" disabled={!selectedContentKeys.length || contentBulkMutation.isPending} onClick={() => { setContentBulkDialog({ decision: "remove", label: "批量移除" }); setContentBulkReasonCode("other"); setContentBulkReason(""); }}>批量移除</Button>
                </div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {selectedContentKeys.length
                    ? "将对所选帖子/评论逐条执行同一审核结论，各自生成独立审计与申诉记录；失败项会列出，不会影响其它条目。"
                    : "勾选左侧帖子或评论后可批量处置；逐条审核仍可在右侧详情中进行。"}
                </p>
              </section>
            ) : null}
            <AdminSplitView
              className="mt-5"
              list={
                <section className="max-h-[calc(100dvh-210px)] overflow-y-auto rounded-[16px] border border-border/70 bg-card">
                  {query.isLoading ? (
                    <div className="space-y-3 p-4" aria-label="正在加载后台数据">
                      {[0, 1, 2].map((item) => (
                        <div
                          key={item}
                          className="h-16 animate-pulse rounded-[12px] bg-secondary/70"
                        />
                      ))}
                    </div>
                  ) : query.isError && !query.data ? (
                    <div className="p-8 text-center">
                      <p className="text-sm text-destructive">
                        后台数据加载失败。
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3"
                        onClick={() => query.refetch()}
                      >
                        重试
                      </Button>
                    </div>
                  ) : operationItems.length ? (
                    <>
                      <div className="divide-y divide-border/60">
                        {operationItems.map((item) => (
                          <div key={`${item.targetType}:${item.id}`} className="flex items-stretch">
                          {section === "users" && isOwner ? (
                            <label className="grid w-12 shrink-0 place-items-center border-r border-border/40" aria-label={`选择用户 ${item.title}`}>
                              <input type="checkbox" className="size-4 accent-primary" checked={selectedUserIds.includes(item.id)} onChange={(event) => setSelectedUserIds((current) => event.target.checked ? [...new Set([...current, item.id])] : current.filter((id) => id !== item.id))} />
                            </label>
                          ) : null}
                          {section === "content" && (item.targetType === "post" || item.targetType === "comment") ? (
                            <label className="grid w-12 shrink-0 place-items-center border-r border-border/40" aria-label={`选择内容 ${item.title}`}>
                              <input
                                type="checkbox"
                                className="size-4 accent-primary"
                                checked={selectedContentKeys.includes(`${item.targetType}:${item.id}`)}
                                onChange={(event) =>
                                  setSelectedContentKeys((current) => {
                                    const key = `${item.targetType}:${item.id}`;
                                    return event.target.checked
                                      ? [...new Set([...current, key])]
                                      : current.filter((value) => value !== key);
                                  })
                                }
                              />
                            </label>
                          ) : null}
                          <button
                            type="button"
                            className={cn(
                              "flex min-h-20 w-full items-center gap-3 px-4 py-3 text-left",
                              selectedKey === `${item.targetType}:${item.id}`
                                ? "bg-primary/[0.055]"
                                : "hover:bg-secondary/35",
                            )}
                            onClick={() =>
                              setSelectedKey(`${item.targetType}:${item.id}`)
                            }
                          >
                            {item.targetType === "circle" ? (
                              <CircleAvatar
                                name={item.title}
                                avatarUrl={item.avatarUrl}
                                className="size-10 rounded-[12px]"
                              />
                            ) : (
                              <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-secondary text-primary">
                                <Icon className="size-5" />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <strong className="block truncate text-sm">
                                {item.title}
                              </strong>
                              <span className="mt-1 block truncate text-xs text-muted-foreground">
                                {operationTargetLabels[item.targetType]} ·{" "}
                                {item.subtitle}
                              </span>
                              <span className="mt-1 block text-[11px] text-muted-foreground">
                                {item.meta}
                                {item.updatedAt
                                  ? ` · ${formatRelativeTime(item.updatedAt)}`
                                  : ""}
                              </span>
                            </span>
                            {item.risk ? (
                              <span
                                className={cn(
                                  "shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold",
                                  item.risk.level === "HIGH"
                                    ? "bg-destructive/10 text-destructive"
                                    : item.risk.level === "MEDIUM"
                                      ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                                      : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                                )}
                              >
                                {item.risk.level}
                              </span>
                            ) : null}
                            <span className="shrink-0 rounded-full bg-secondary px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                              {operationStatusLabel(item)}
                            </span>
                          </button>
                          </div>
                        ))}
                      </div>
                      <AdminListPagination
                        total={operationItems.length}
                        hasMore={Boolean(query.hasNextPage)}
                        isLoadingMore={query.isFetchingNextPage}
                        isLoadMoreError={query.isFetchNextPageError}
                        onLoadMore={() => {
                          if (!query.hasNextPage || query.isFetchingNextPage)
                            return;
                          void query.fetchNextPage();
                        }}
                        onRetry={() => void query.fetchNextPage()}
                      />
                    </>
                  ) : (
                    <AdminTableEmpty title="暂无数据" description="当前筛选条件下没有匹配的记录，可调整筛选或搜索条件。" />
                  )}
                </section>
              }
              detail={
                <section className="min-h-[480px] rounded-[16px] border border-border/70 bg-card p-5">
                  {!selected ? (
                    <p className="flex min-h-72 items-center justify-center text-sm text-muted-foreground">
                      选择左侧对象查看详情
                    </p>
                  ) : selected.targetType === "system" ? (
                    <div>
                      <p className="text-xs font-semibold text-primary">
                        系统状态
                      </p>
                      <h2 className="mt-2 text-xl font-semibold">
                        {selected.title}
                      </h2>
                      <p className="mt-3 text-sm text-muted-foreground">
                        {selected.meta}
                      </p>
                      <p className="mt-5 rounded-[12px] bg-secondary/45 p-4 text-sm leading-6 text-muted-foreground">
                        本模块只读，不展示连接串、密钥或用户隐私数据。
                      </p>
                    </div>
                  ) : detail.isLoading ? (
                    <div className="space-y-3">
                      {[0, 1, 2].map((item) => (
                        <div
                          key={item}
                          className="h-16 animate-pulse rounded-[12px] bg-secondary/70"
                        />
                      ))}
                    </div>
                  ) : detail.data ? (
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-border px-2 py-1 text-[11px] font-semibold">
                          {operationTargetLabels[detail.data.item.targetType]}
                        </span>
                        <span className="rounded-full bg-secondary px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                          {operationStatusLabel(detail.data.item)}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        {detail.data.item.targetType === "circle" ? (
                          <CircleAvatar
                            name={detail.data.item.title}
                            avatarUrl={detail.data.item.avatarUrl}
                            className="size-12 rounded-[14px]"
                          />
                        ) : null}
                        <h2 className="min-w-0 text-xl font-semibold">
                          {detail.data.item.title}
                        </h2>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {detail.data.item.subtitle}
                      </p>
                      {detail.data.snapshot.excerpt ? (
                        <p className="mt-4 rounded-[12px] bg-secondary/40 p-4 text-sm leading-6">
                          {String(detail.data.snapshot.excerpt)}
                        </p>
                      ) : null}
                      {detail.data.item.risk && !detail.data.reviewContext ? (
                        <section className="mt-4 rounded-[12px] border border-border/70 bg-secondary/25 p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-sm">内容风险</strong>
                            <span
                              className={cn(
                                "rounded-full px-2 py-1 text-[11px] font-semibold",
                                detail.data.item.risk.level === "HIGH"
                                  ? "bg-destructive/10 text-destructive"
                                  : detail.data.item.risk.level === "MEDIUM"
                                    ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                                    : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                              )}
                            >
                              {detail.data.item.risk.level} · {detail.data.item.risk.score} 分
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              规则 v{detail.data.item.risk.ruleVersion} · {detail.data.item.risk.visibility}
                            </span>
                          </div>
                          <p className="mt-2 text-xs leading-5 text-muted-foreground">
                            {detail.data.item.risk.reasonCodes.length
                              ? detail.data.item.risk.reasonCodes.join(" · ")
                              : "未命中额外风险信号"}
                          </p>
                        </section>
                      ) : null}
                      {detail.data.reviewContext ? (
                        <div className="mt-4">
                          <AdminModerationReviewContext
                            context={detail.data.reviewContext}
                          />
                        </div>
                      ) : null}
                      <div className="mt-5 flex flex-wrap gap-2 border-y border-border/60 py-4">
                        {detail.data.item.targetType === "circle" && detail.data.snapshot.ownerId ? (
                          <>
                            {detail.data.item.status === "archived" ? (
                              <Button
                                type="button"
                                onClick={() => {
                                  setCircleLifecycleDialog({ action: "restore", name: detail.data.item.title });
                                  setCircleLifecycleReason("");
                                }}
                              >
                                <Undo2 className="size-4" />
                                恢复此圈子（保留原审核与可见范围）
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="destructive"
                                onClick={() => {
                                  setCircleLifecycleDialog({ action: "archive", name: detail.data.item.title });
                                  setCircleLifecycleReason("");
                                }}
                              >
                                <Trash2 className="size-4" />
                                关闭此圈子（停止加入、发帖与分发）
                              </Button>
                            )}
                            <Button asChild type="button" variant="ghost">
                              <a href={`/circles/${String(detail.data.snapshot.slug ?? "")}`} target="_blank" rel="noreferrer">
                                <ExternalLink className="size-4" />
                                查看圈子页面
                              </a>
                            </Button>
                          </>
                        ) : detail.data.item.targetType === "circle" ? (
                          <p className="text-sm text-muted-foreground">
                            系统功能圈不使用用户圈的关闭/恢复流程。
                          </p>
                        ) : null}
                        {detail.data.item.targetType === "post" ||
                        detail.data.item.targetType === "comment" ? (
                          <>
                            <Button
                              type="button"
                              disabled={
                                (detail.data.item.status === "approved" &&
                                  detail.data.item.risk?.level === "LOW") ||
                                reviewMutation.isPending
                              }
                              onClick={() => {
                                setReviewDialog({ decision: "approve", label: `确认此${operationTargetLabels[detail.data.item.targetType]}无风险并恢复正常分发` });
                                setReviewReasonCode("other");
                                setReviewReason("已完成内容与上下文核查，暂未发现违反社区规范的风险。");
                              }}
                            >
                              <CheckCircle2 className="size-4" />
                              确认无风险并恢复正常分发
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              disabled={reviewMutation.isPending}
                              onClick={() => {
                                setReviewDialog({ decision: "limit", label: `限制此${operationTargetLabels[detail.data.item.targetType]}传播（不处罚账号）` });
                                setReviewReasonCode("other");
                                setReviewReason("");
                              }}
                            >
                              <ShieldMinus className="size-4" />
                              限制此内容传播（不处罚账号）
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              disabled={reviewMutation.isPending}
                              onClick={() => {
                                setReviewDialog({ decision: "remove", label: `移除此${operationTargetLabels[detail.data.item.targetType]}（不封禁账号）` });
                                setReviewReasonCode("other");
                                setReviewReason("");
                              }}
                            >
                              <Trash2 className="size-4" />
                              移除此内容（不封禁账号）
                            </Button>
                            <Button asChild type="button" variant="ghost">
                              <a
                                href={
                                  detail.data.item.targetType === "post"
                                    ? `/posts/${detail.data.item.id}`
                                    : `/posts/${String(detail.data.snapshot.postId ?? "")}`
                                }
                                target="_blank"
                                rel="noreferrer"
                              >
                                <ExternalLink className="size-4" />
                                前台查看
                              </a>
                            </Button>
                          </>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          disabled={createCase.isPending}
                          onClick={() => {
                            if (detail.data.item.openCaseId) {
                              router.push(
                                `/admin?section=cases&case=${detail.data.item.openCaseId}`,
                              );
                              return;
                            }
                            createCase.mutate(detail.data.item);
                          }}
                        >
                          <ShieldAlert className="size-4" />
                          {detail.data.item.openCaseId
                            ? "进入治理案件"
                            : detail.data.item.targetType === "user"
                              ? "创建账号治理案件"
                              : "建立治理案件"}
                        </Button>
                        {detail.data.item.targetType === "user" &&
                        detail.data.adminControls?.canAdministerIdentity ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setIdentityDialog({ action: "grant" });
                              setIdentityReason("");
                              setIdentityExpiresAt("");
                            }}
                          >
                            <BadgeCheck className="size-4" />
                            直接授予认证身份
                          </Button>
                        ) : null}
                        {detail.data.item.targetType === "user" &&
                        detail.data.adminControls?.canManageStaffRoles ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              router.push("/admin?section=roles")
                            }
                          >
                            <UserCog className="size-4" />
                            管理治理人员账号
                          </Button>
                        ) : null}
                      </div>
                      {detail.data.item.targetType === "user" ? (
                        <p className="mt-3 text-xs leading-5 text-muted-foreground">
                          警告、禁发、禁私信和停用必须关联治理案件；直接授予会生成认证记录；治理人员账号独立于社区用户，并受最后一位创始人保护。
                        </p>
                      ) : null}
                      {detail.data.item.targetType === "user" ? (
                        <AdminUserWorkspace
                          detail={detail.data}
                          isOwner={isOwner}
                        />
                      ) : null}
                      {detail.data.activeActions.length ? (
                        <section className="mt-5">
                          <h3 className="text-sm font-semibold">当前有效处置</h3>
                          <div className="mt-2 divide-y divide-border/60 rounded-[12px] border border-border/70">
                            {detail.data.activeActions.map((action) => (
                              <div
                                key={action.id}
                                className="flex items-start gap-3 p-3"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-semibold">
                                    {moderationActionLabels[
                                      action.actionType as ModerationActionType
                                    ] ?? action.actionType}
                                  </p>
                                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                    {action.userMessage}
                                  </p>
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setRevokeAction({
                                      id: action.id,
                                      label:
                                        moderationActionLabels[
                                          action.actionType as ModerationActionType
                                        ] ?? action.actionType,
                                    })
                                  }
                                >
                                  <Undo2 className="size-4" />
                                  撤销
                                </Button>
                              </div>
                            ))}
                          </div>
                        </section>
                      ) : null}
                      {detail.data.identityClaims?.length ? (
                        <section className="mt-5">
                          <h3 className="text-sm font-semibold">认证身份记录</h3>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {detail.data.identityClaims.map((claim, index) => (
                              <span
                                key={`${claim.type}:${index}`}
                                className="inline-flex min-h-9 items-center gap-1 rounded-[9px] bg-blue-500/10 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300"
                              >
                                {identityClaimTypeLabel(claim.type)} ·{" "}
                                {identityClaimStatusLabel(claim.status)}
                                {claim.status === "active" &&
                                detail.data.adminControls
                                  ?.canAdministerIdentity ? (
                                  <button
                                    type="button"
                                    className="ml-1 min-h-7 border-l border-blue-500/20 pl-2 text-[11px] text-destructive"
                                    onClick={() => {
                                      setIdentityDialog({
                                        action: "revoke",
                                        claimId: claim.id,
                                        label:
                                          identityClaimTypeLabel(claim.type),
                                      });
                                      setIdentityReason("");
                                    }}
                                  >
                                    撤销
                                  </button>
                                ) : null}
                              </span>
                            ))}
                          </div>
                        </section>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-sm text-destructive">
                      详情加载失败，请刷新后重试。
                    </p>
                  )}
                </section>
              }
            />
          </>
        ) : (
          <section className="mt-6 flex min-h-48 items-start gap-4 rounded-[16px] border border-border/70 bg-card p-5">
            <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary">
              <Icon className="size-5" />
            </span>
            <div>
              <h2 className="font-semibold">模块接入状态</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {content.status}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                当前仅作本地预览或状态说明，因此不会显示无效操作按钮。
              </p>
            </div>
          </section>
        )}
      </div>
      <MockDialog
        open={Boolean(circleLifecycleDialog)}
        variant="confirm"
        title={circleLifecycleDialog?.action === "archive" ? `关闭“${circleLifecycleDialog.name}”` : `恢复“${circleLifecycleDialog?.name ?? "圈子"}”`}
        description={
          circleLifecycleDialog?.action === "archive"
            ? "关闭后将停止加入、发帖、群聊新消息及首页/搜索分发，但不会删除帖子、评论、媒体、收藏、消息或审计数据。"
            : "恢复只改变生命周期；原审核状态和历史可见范围不会自动修改，也不会自动公开受限圈子。"
        }
        onClose={() => {
          if (circleLifecycleMutation.isPending) return;
          setCircleLifecycleDialog(null);
          setCircleLifecycleReason("");
        }}
        actions={
          <>
            <Button type="button" variant="outline" disabled={circleLifecycleMutation.isPending} onClick={() => setCircleLifecycleDialog(null)}>
              取消
            </Button>
            <Button
              type="button"
              variant={circleLifecycleDialog?.action === "archive" ? "destructive" : "default"}
              disabled={circleLifecycleReason.trim().length < 10 || circleLifecycleMutation.isPending}
              onClick={() => circleLifecycleMutation.mutate()}
            >
              {circleLifecycleMutation.isPending ? "处理中…" : circleLifecycleDialog?.action === "archive" ? "确认关闭圈子" : "确认恢复圈子"}
            </Button>
          </>
        }
      >
        <Textarea
          value={circleLifecycleReason}
          className="min-h-24"
          placeholder="填写操作原因，至少 10 个字（将写入审计记录）"
          onChange={(event) => setCircleLifecycleReason(event.target.value)}
        />
      </MockDialog>
      <MockDialog
        open={Boolean(bulkAction)}
        variant="confirm"
        title={bulkAction === "revoke_sessions" ? "强制退出所选用户" : "重算所选用户成长数据"}
        description={`将处理已明确选择的 ${selectedUserIds.length} 个用户；结果会逐个写入后台审计。`}
        onClose={() => !bulkMutation.isPending && setBulkAction(null)}
        actions={<><Button type="button" variant="outline" disabled={bulkMutation.isPending} onClick={() => setBulkAction(null)}>取消</Button><Button type="button" disabled={bulkReason.trim().length < 10 || bulkMutation.isPending} onClick={() => bulkMutation.mutate()}>{bulkMutation.isPending ? "处理中…" : "确认执行"}</Button></>}
      >
        <Textarea value={bulkReason} className="min-h-24" placeholder="至少 10 个字，说明本次批量操作原因" onChange={(event) => setBulkReason(event.target.value)} />
      </MockDialog>
      <MockDialog
        open={cleanupOpen}
        variant="confirm"
        title={`永久删除 ${cleanupDryRun?.impacts.length ?? 0} 个账号？`}
        description="删除会移除账号及其线上关联数据并释放邮箱和用户名；这不是封禁，也不会把邮箱或用户名加入黑名单。"
        onClose={() => !cleanupPurge.isPending && setCleanupOpen(false)}
        actions={<><Button type="button" variant="outline" disabled={cleanupPurge.isPending} onClick={() => setCleanupOpen(false)}>取消</Button><Button type="button" variant="destructive" disabled={cleanupPurge.isPending || cleanupReason.trim().length < 10 || !cleanupConfirmed || Boolean(cleanupDryRun?.impacts.some((impact) => impact.blockers.length))} onClick={() => cleanupPurge.mutate()}>{cleanupPurge.isPending ? "永久删除中…" : `永久删除 ${cleanupDryRun?.impacts.length ?? 0} 个账号`}</Button></>}
      >
        <div className="max-h-[48vh] space-y-3 overflow-y-auto pr-1">
          {(cleanupDryRun?.impacts ?? []).map((impact) => (
            <article key={impact.userId} className="rounded-[12px] border border-border/70 p-3">
              <p className="break-all text-sm font-bold">{impact.label}</p>
              <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs text-muted-foreground sm:grid-cols-3">
                {Object.entries(impact.counts).filter(([key]) => !["interactions", "relationships", "growthAndBadges"].includes(key)).map(([key, value]) => <span key={key} className="rounded-[8px] bg-secondary/55 px-2 py-1.5">{({ users: "用户账号", profiles: "资料", posts: "帖子", comments: "评论", notifications: "通知", sessions: "登录会话", likesAndBookmarks: "点赞/收藏", follows: "关注关系", blocks: "拉黑关系", conversations: "聊天会话", messages: "聊天消息", mediaSources: "媒体源文件", mediaDerivatives: "媒体变体", privateVerificationMedia: "认证私密材料", circlesOwned: "创建的圈子", circleMemberships: "圈子成员关系", verificationRecords: "学生认证记录", growthContributions: "成长贡献", badges: "徽章记录", reportsAndGovernance: "举报/治理记录" } as Record<string, string>)[key] ?? key}：{value}</span>)}
              </div>
               {impact.blockers.length ? <div className="mt-2 rounded-[9px] bg-destructive/10 px-2.5 py-2 text-xs text-destructive">暂不能删除：{impact.blockers.map((item) => `${item.label} ${item.count}`).join("、")}</div> : <p className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">未发现阻止永久删除的法律、财务或共享资源依赖</p>}
            </article>
          ))}
        </div>
        <p className="mt-3 rounded-[10px] bg-amber-500/10 p-3 text-xs leading-5 text-amber-900 dark:text-amber-100">{cleanupDryRun?.historicalBackupNotice}</p>
        <Textarea value={cleanupReason} className="mt-3 min-h-20" placeholder="至少 10 个字，说明永久删除原因（写入审计记录）" onChange={(event) => setCleanupReason(event.target.value)} />
        <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-[12px] border border-destructive/25 bg-destructive/5 p-3 text-sm leading-6">
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-destructive" checked={cleanupConfirmed} onChange={(event) => setCleanupConfirmed(event.target.checked)} />
          <span>我确认要永久删除这些账号及其线上关联数据。删除后账号本身不会被封禁，邮箱和用户名可重新注册。</span>
        </label>
        {!cleanupConfirmed ? <p className="mt-2 text-xs text-muted-foreground">请先勾选删除确认。</p> : cleanupReason.trim().length < 10 ? <p className="mt-2 text-xs text-muted-foreground">请填写至少 10 个字的删除原因。</p> : null}
      </MockDialog>
      <MockDialog
        open={Boolean(revokeAction)}
        variant="confirm"
        title={`撤销“${revokeAction?.label ?? "治理处置"}”`}
        description="撤销会按当前有效处罚重新计算对象状态，并写入不可变审计记录。"
        onClose={() => {
          setRevokeAction(null);
          setRevokeReason("");
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRevokeAction(null);
                setRevokeReason("");
              }}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={revokeReason.trim().length < 10 || revoke.isPending}
              onClick={() => revoke.mutate()}
            >
              {revoke.isPending ? "撤销中..." : "确认撤销"}
            </Button>
          </>
        }
      >
        <Textarea
          value={revokeReason}
          className="min-h-24 rounded-[11px]"
          placeholder="填写撤销依据，至少 10 个字"
          onChange={(event) => setRevokeReason(event.target.value)}
        />
      </MockDialog>
      <MockDialog
        open={Boolean(reviewDialog)}
        variant="confirm"
        title={reviewDialog?.label ?? "内容审核"}
        description={
          reviewDialog?.decision === "approve"
            ? "通过后内容恢复公开展示，并同步开放搜索与正常推荐资格。"
            : "该操作会关联治理案件，通知作者并提供申诉入口，同时写入不可删除的审计记录。"
        }
        onClose={() => {
          if (reviewMutation.isPending) return;
          setReviewDialog(null);
          setReviewReason("");
          setReviewReasonCode("other");
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={reviewMutation.isPending}
              onClick={() => setReviewDialog(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant={reviewDialog?.decision === "remove" ? "destructive" : "default"}
              disabled={reviewReason.trim().length < 10 || reviewMutation.isPending}
              onClick={() => reviewMutation.mutate()}
            >
              {reviewMutation.isPending ? "处理中…" : `确认${reviewDialog?.label ?? "审核"}`}
            </Button>
          </>
        }
      >
        <label className="grid gap-1.5 text-xs font-semibold">
          规范分类
          <select
            value={reviewReasonCode}
            className="min-h-11 rounded-[10px] border border-input bg-card px-3 text-sm"
            onChange={(event) =>
              setReviewReasonCode(event.target.value as ModerationReasonCode)
            }
          >
            {MODERATION_REASON_CODES.map((reasonCode) => (
              <option key={reasonCode} value={reasonCode}>
                {moderationReasonLabels[reasonCode]}
              </option>
            ))}
          </select>
        </label>
        <Textarea
          value={reviewReason}
          className="mt-3 min-h-28 rounded-[11px]"
          placeholder="填写面向作者的审核结论，至少 10 个字"
          onChange={(event) => setReviewReason(event.target.value)}
        />
      </MockDialog>
      <MockDialog
        open={Boolean(contentBulkDialog)}
        variant="confirm"
        title={contentBulkDialog?.label ?? "批量内容审核"}
        description="将对所选帖子与评论逐条应用相同结论，分别生成审计、作者通知与申诉入口；此操作不可批量撤销。"
        onClose={() => {
          if (contentBulkMutation.isPending) return;
          setContentBulkDialog(null);
          setContentBulkReason("");
          setContentBulkReasonCode("other");
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={contentBulkMutation.isPending}
              onClick={() => setContentBulkDialog(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant={contentBulkDialog?.decision === "remove" ? "destructive" : "default"}
              disabled={contentBulkReason.trim().length < 10 || contentBulkMutation.isPending}
              onClick={() => contentBulkMutation.mutate()}
            >
              {contentBulkMutation.isPending
                ? "逐条处理中…"
                : `确认对 ${selectedContentKeys.length} 条执行`}
            </Button>
          </>
        }
      >
        <label className="grid gap-1.5 text-xs font-semibold">
          规范分类
          <select
            value={contentBulkReasonCode}
            className="min-h-11 rounded-[10px] border border-input bg-card px-3 text-sm"
            onChange={(event) =>
              setContentBulkReasonCode(event.target.value as ModerationReasonCode)
            }
          >
            {MODERATION_REASON_CODES.map((reasonCode) => (
              <option key={reasonCode} value={reasonCode}>
                {moderationReasonLabels[reasonCode]}
              </option>
            ))}
          </select>
        </label>
        <Textarea
          value={contentBulkReason}
          className="mt-3 min-h-28 rounded-[11px]"
          placeholder="填写统一的面向作者审核结论，至少 10 个字"
          onChange={(event) => setContentBulkReason(event.target.value)}
        />
      </MockDialog>
      <MockDialog
        open={Boolean(identityDialog)}
        variant="confirm"
        title={
          identityDialog?.action === "revoke"
            ? `撤销${identityDialog.label}？`
            : "直接授予认证身份"
        }
        description={
          identityDialog?.action === "revoke"
            ? "撤销后会重新计算主身份、认证徽章和成长事件，并向用户发送系统通知。"
            : "仅在已经核验可靠材料或线下情况后使用。操作会生成认证申请、认证身份记录和审计记录。"
        }
        onClose={() => {
          setIdentityDialog(null);
          setIdentityReason("");
          setIdentityExpiresAt("");
        }}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIdentityDialog(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant={
                identityDialog?.action === "revoke"
                  ? "destructive"
                  : "default"
              }
              disabled={
                identityReason.trim().length < 10 ||
                identityMutation.isPending
              }
              onClick={() => identityMutation.mutate()}
            >
              {identityMutation.isPending
                ? "处理中"
                : identityDialog?.action === "revoke"
                  ? "确认撤销"
                  : "确认授予"}
            </Button>
          </>
        }
      >
        {identityDialog?.action === "grant" ? (
          <div className="grid grid-cols-3 gap-2">
            {(["student", "alumni", "staff"] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={identityType === type}
                className={cn(
                  "min-h-11 rounded-[10px] border px-2 text-xs font-semibold",
                  identityType === type
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground",
                )}
                onClick={() => setIdentityType(type)}
              >
                {identityClaimTypeLabel(type)}
              </button>
            ))}
          </div>
        ) : null}
        {identityDialog?.action === "grant" ? (
          <CampusDateField
            label="有效期（可选）"
            value={identityExpiresAt}
            wrapperClassName="mt-3 text-xs"
            description="有效至所选日期的北京时间 23:59:59。"
            onValueChange={setIdentityExpiresAt}
          />
        ) : null}
        <Textarea
          value={identityReason}
          className="mt-3 min-h-24 rounded-[11px]"
          placeholder="填写核验依据或撤销原因，至少 10 个字"
          onChange={(event) => setIdentityReason(event.target.value)}
        />
      </MockDialog>
    </main>
  );
}
