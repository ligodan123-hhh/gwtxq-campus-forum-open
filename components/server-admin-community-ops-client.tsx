"use client";

import { useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { AdminPageHeader } from "@/components/admin-shell";
import { AdminTableEmpty } from "@/components/admin-polish";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  accountDesignationLabels,
  contentOperationSlotLabels,
  type AccountDesignationViewModel,
  type ContentOperationSlot,
  type ContentOperationViewModel,
  type DistributionGrantViewModel,
} from "@/lib/community-ops";
import {
  MANUAL_BADGE_ICON_PRESETS,
  MANUAL_BADGE_STYLE_PRESETS,
  manualBadgeIconLabels,
  manualBadgeStyleLabels,
} from "@/lib/manual-badge-presets";
import { cn } from "@/lib/utils";

type OpsResponse = {
  contentOps: ContentOperationViewModel[];
  designations: AccountDesignationViewModel[];
  distribution: DistributionGrantViewModel[];
};

type Tab = "content" | "designation" | "distribution" | "manual-badge";
const key = ["admin", "community-ops"] as const;

export function ServerAdminCommunityOpsClient() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("content");
  const [error, setError] = useState("");

  const data = useQuery({
    queryKey: key,
    queryFn: () => apiRequest<OpsResponse>("/api/admin/community-ops"),
  });

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest("/api/admin/community-ops", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      setError("");
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (cause) =>
      setError(
        cause instanceof ApiClientError ? cause.message : "操作失败，请重试。",
      ),
  });

  const badgeMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest("/api/admin/badges", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => setError(""),
    onError: (cause) =>
      setError(
        cause instanceof ApiClientError ? cause.message : "操作失败，请重试。",
      ),
  });

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "content", label: "内容运营" },
    { id: "designation", label: "特殊账号" },
    { id: "distribution", label: "分发授权" },
    { id: "manual-badge", label: "人工徽章" },
  ];

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 py-5 sm:px-6 lg:px-8">
      <AdminPageHeader
        eyebrow="社区运营"
        title="内容运营与特殊账号"
        description="独立运营槽位不伪装成“最新”；身份展示与流量分发分离；人工徽章只能使用安全预设。全部动作写入审计。"
      />

      <div className="mt-5 flex flex-wrap gap-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              "min-h-10 rounded-full px-4 text-sm font-bold",
              tab === item.id ? "bg-primary text-white" : "bg-secondary text-muted-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      {tab !== "manual-badge" && data.isError ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-red-600">
          <span>{data.error instanceof ApiClientError ? data.error.message : "运营记录读取失败，请重试。"}</span>
          <Button type="button" variant="outline" disabled={data.isFetching} onClick={() => void data.refetch()}>
            {data.isFetching ? "正在读取…" : "重试读取"}
          </Button>
        </div>
      ) : null}

      {tab === "content" && (!data.isError || data.data) ? (
        <ContentOpsTab
          items={data.data?.contentOps ?? []}
          loading={data.isLoading}
          disabled={mutation.isPending}
          onAdd={(payload) => mutation.mutate({ action: "add_content_op", ...payload })}
          onWithdraw={(id, reason) =>
            mutation.mutate({ action: "withdraw_content_op", id, reason })
          }
        />
      ) : null}

      {tab === "designation" && (!data.isError || data.data) ? (
        <DesignationTab
          items={data.data?.designations ?? []}
          loading={data.isLoading}
          disabled={mutation.isPending}
          onGrant={(payload) => mutation.mutate({ action: "grant_designation", ...payload })}
          onWithdraw={(id, reason) =>
            mutation.mutate({ action: "withdraw_designation", id, reason })
          }
        />
      ) : null}

      {tab === "distribution" && (!data.isError || data.data) ? (
        <DistributionTab
          items={data.data?.distribution ?? []}
          loading={data.isLoading}
          disabled={mutation.isPending}
          onGrant={(payload) => mutation.mutate({ action: "grant_distribution", ...payload })}
          onWithdraw={(id, reason) =>
            mutation.mutate({ action: "withdraw_distribution", id, reason })
          }
        />
      ) : null}

      {tab === "manual-badge" ? (
        <ManualBadgeTab disabled={badgeMutation.isPending} onCreate={(payload) => badgeMutation.mutate({ action: "create_definition", ...payload })} />
      ) : null}
    </div>
  );
}

function RowShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[360px_1fr]">
      {children}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[18px] border border-border/70 bg-card p-4">
      <h3 className="text-sm font-bold">{title}</h3>
      <div className="mt-3 grid gap-2">{children}</div>
    </section>
  );
}

function ContentOpsTab({
  items,
  loading,
  disabled,
  onAdd,
  onWithdraw,
}: {
  items: ContentOperationViewModel[];
  loading: boolean;
  disabled: boolean;
  onAdd: (payload: {
    postId: string;
    slot: ContentOperationSlot;
    circleId: string | null;
    reason: string;
  }) => void;
  onWithdraw: (id: string, reason: string) => void;
}) {
  const [postId, setPostId] = useState("");
  const [slot, setSlot] = useState<ContentOperationSlot>("home_featured");
  const [circleId, setCircleId] = useState("");
  const [reason, setReason] = useState("");
  return (
    <RowShell>
      <Panel title="新增运营槽位">
        <p className="text-xs leading-5 text-muted-foreground">首页精选与平台推荐展示在对应首页频道的精选区；圈子置顶展示在指定圈子的内容顶部。仅展示当前可见内容，撤回或到期后自动停止展示。</p>
        <Input placeholder="帖子 UUID" value={postId} onChange={(e) => setPostId(e.target.value)} />
        <select className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm" value={slot} onChange={(e) => setSlot(e.target.value as ContentOperationSlot)}>
          {Object.entries(contentOperationSlotLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        {slot === "circle_pinned" ? (
          <Input placeholder="圈子 UUID（圈子置顶必填）" value={circleId} onChange={(e) => setCircleId(e.target.value)} />
        ) : null}
        <Input placeholder="运营原因（审计留痕）" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button
          type="button"
          disabled={disabled || !postId || reason.trim().length < 2}
          onClick={() =>
            onAdd({
              postId: postId.trim(),
              slot,
              circleId: circleId.trim() || null,
              reason: reason.trim(),
            })
          }
        >
          加入运营槽位
        </Button>
        <p className="text-[11px] text-muted-foreground">“最新”列表始终按发布时间排序，运营内容只出现在明确标识的独立槽位。</p>
      </Panel>
      <Panel title="当前运营记录">
        {loading ? <p className="text-sm text-muted-foreground">加载中…</p> : items.length ? (
          <div className="grid gap-2">
            {items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 rounded-[12px] border border-border/60 p-3 text-[12.5px]">
                <div className="min-w-0">
                  <p className="font-bold">{contentOperationSlotLabels[item.slot]} · {item.status === "active" ? "生效中" : "已撤回"}</p>
                  <p className="truncate text-muted-foreground">{item.postTitle ?? item.postId} {item.postAuthorHandle ? `· @${item.postAuthorHandle}` : ""}</p>
                  <p className="text-muted-foreground">{item.reason}</p>
                </div>
                {item.status === "active" ? (
                  <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => onWithdraw(item.id, "运营撤回")}>撤回</Button>
                ) : null}
              </div>
            ))}
          </div>
        ) : <AdminTableEmpty title="暂无运营记录" description="当前范围还没有运营记录。" />}
      </Panel>
    </RowShell>
  );
}

function DesignationTab({
  items,
  loading,
  disabled,
  onGrant,
  onWithdraw,
}: {
  items: AccountDesignationViewModel[];
  loading: boolean;
  disabled: boolean;
  onGrant: (payload: { handle: string; type: AccountDesignationViewModel["type"]; reason: string }) => void;
  onWithdraw: (id: string, reason: string) => void;
}) {
  const [handle, setHandle] = useState("");
  const [type, setType] = useState<AccountDesignationViewModel["type"]>("platform_official");
  const [reason, setReason] = useState("");
  return (
    <RowShell>
      <Panel title="授予身份（仅展示）">
        <Input placeholder="用户 handle（@ 后部分）" value={handle} onChange={(e) => setHandle(e.target.value)} />
        <select className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm" value={type} onChange={(e) => setType(e.target.value as AccountDesignationViewModel["type"])}>
          {Object.entries(accountDesignationLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <Input placeholder="授予原因（审计）" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button type="button" disabled={disabled || !handle || reason.trim().length < 2} onClick={() => onGrant({ handle: handle.trim(), type, reason: reason.trim() })}>
          授予身份
        </Button>
        <p className="text-[11px] text-muted-foreground">身份只影响展示标识，不会自动获得任何推荐流量；如需流量请在“分发授权”单独授予。</p>
      </Panel>
      <Panel title="身份记录">
        {loading ? <p className="text-sm text-muted-foreground">加载中…</p> : items.length ? (
          <div className="grid gap-2">
            {items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 rounded-[12px] border border-border/60 p-3 text-[12.5px]">
                <div>
                  <p className="font-bold">{accountDesignationLabels[item.type]} · {item.status === "active" ? "生效中" : "已撤回"}</p>
                  <p className="text-muted-foreground">{item.userNickname ?? "未知用户"} · @{item.userHandle ?? "—"} · {item.reason}</p>
                </div>
                {item.status === "active" ? (
                  <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => onWithdraw(item.id, "身份撤回")}>撤回</Button>
                ) : null}
              </div>
            ))}
          </div>
        ) : <AdminTableEmpty title="暂无身份记录" description="当前范围还没有身份记录。" />}
      </Panel>
    </RowShell>
  );
}

function DistributionTab({
  items,
  loading,
  disabled,
  onGrant,
  onWithdraw,
}: {
  items: DistributionGrantViewModel[];
  loading: boolean;
  disabled: boolean;
  onGrant: (payload: { handle: string; boostCap: number; reason: string }) => void;
  onWithdraw: (id: string, reason: string) => void;
}) {
  const [handle, setHandle] = useState("");
  const [boostCap, setBoostCap] = useState("20");
  const [reason, setReason] = useState("");
  return (
    <RowShell>
      <Panel title="授予分发加权（有上限）">
        <Input placeholder="用户 handle" value={handle} onChange={(e) => setHandle(e.target.value)} />
        <Input type="number" min={0} max={100} placeholder="加权上限 0-100" value={boostCap} onChange={(e) => setBoostCap(e.target.value)} />
        <Input placeholder="授权原因（审计）" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button
          type="button"
          disabled={disabled || !handle || reason.trim().length < 2}
          onClick={() => onGrant({ handle: handle.trim(), boostCap: Number(boostCap), reason: reason.trim() })}
        >
          授予分发加权
        </Button>
      </Panel>
      <Panel title="分发授权记录">
        {loading ? <p className="text-sm text-muted-foreground">加载中…</p> : items.length ? (
          <div className="grid gap-2">
            {items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 rounded-[12px] border border-border/60 p-3 text-[12.5px]">
                <div>
                  <p className="font-bold">加权 {item.boostCap} · {item.status === "active" ? "生效中" : "已撤回"}</p>
                  <p className="text-muted-foreground">{item.userNickname ?? "未知用户"} · @{item.userHandle ?? "—"} · {item.reason}</p>
                </div>
                {item.status === "active" ? (
                  <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => onWithdraw(item.id, "分发撤回")}>撤回</Button>
                ) : null}
              </div>
            ))}
          </div>
        ) : <AdminTableEmpty title="暂无分发授权" description="当前范围还没有分发授权。" />}
      </Panel>
    </RowShell>
  );
}

function ManualBadgeTab({
  disabled,
  onCreate,
}: {
  disabled: boolean;
  onCreate: (payload: {
    key: string;
    name: string;
    description: string;
    icon: string;
    style: string;
  }) => void;
}) {
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState<string>(MANUAL_BADGE_ICON_PRESETS[0]);
  const [style, setStyle] = useState<string>(MANUAL_BADGE_STYLE_PRESETS[0]);
  return (
    <RowShell>
      <Panel title="创建人工徽章定义">
        <Input placeholder="标识（字母/数字/连字符，自动加 manual- 前缀）" value={key} onChange={(e) => setKey(e.target.value)} />
        <Input placeholder="徽章名称（≤40 字）" value={name} onChange={(e) => setName(e.target.value)} />
        <Input placeholder="公开说明（≤200 字）" value={description} onChange={(e) => setDescription(e.target.value)} />
        <select className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm" value={icon} onChange={(e) => setIcon(e.target.value)}>
          {MANUAL_BADGE_ICON_PRESETS.map((value) => (
            <option key={value} value={value}>{manualBadgeIconLabels[value]}（{value}）</option>
          ))}
        </select>
        <select className="min-h-11 rounded-[12px] border border-input bg-background px-3 text-sm" value={style} onChange={(e) => setStyle(e.target.value)}>
          {MANUAL_BADGE_STYLE_PRESETS.map((value) => (
            <option key={value} value={value}>{manualBadgeStyleLabels[value]}（{value}）</option>
          ))}
        </select>
        <Button
          type="button"
          disabled={disabled || !key || !name || description.trim().length < 2}
          onClick={() => onCreate({ key: key.trim(), name: name.trim(), description: description.trim(), icon, style })}
        >
          创建人工徽章
        </Button>
        <p className="text-[11px] text-muted-foreground">只能选择固定图标与配色，不允许自定义 HTML/CSS/SVG；发放与撤回在“徽章管理”按用户进行。</p>
      </Panel>
      <Panel title="说明">
        <p className="text-[12.5px] leading-6 text-muted-foreground">
          系统徽章由规则自动派生，人工徽章 grantMode=manual。创建定义后，到「徽章管理」搜索用户 handle，选择该 manual- 徽章发放，可设置有效期与原因；撤回保留审计，不删除历史。
        </p>
      </Panel>
    </RowShell>
  );
}
