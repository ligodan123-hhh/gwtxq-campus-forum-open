"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  FlaskConical,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";

import { AdminStatusNotice } from "@/components/admin-shell";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import {
  DEFAULT_RECOMMENDATION_PARAMETERS,
  DEFAULT_RECOMMENDATION_WEIGHTS,
  recommendationParametersSchema,
  recommendationWeightsSchema,
  type RecommendationParameters,
  type RecommendationWeights,
} from "@/lib/recommendation-config";
import { cn } from "@/lib/utils";

type DiscoveryPanel = "search" | "recommendation" | "safety";

const panelDefinitions = [
  {
    key: "search" as const,
    title: "搜索运营",
    description: "搜索词、无结果查询、同义词与安全功能直达。",
    icon: Search,
  },
  {
    key: "recommendation" as const,
    title: "推荐运营",
    description: "版本化权重、安全探索、回滚与得分解释。",
    icon: Sparkles,
  },
  {
    key: "safety" as const,
    title: "安全规则",
    description: "字面量风险信号、人工复核和暂缓展示规则。",
    icon: ShieldCheck,
  },
];

function errorMessage(error: unknown) {
  return error instanceof ApiClientError
    ? error.message
    : "操作失败，请刷新后重试。";
}

function PanelNavigation({ activePanel }: { activePanel?: string | null }) {
  const router = useRouter();
  return (
    <section className="rounded-[16px] border border-border/70 bg-card p-4">
      <div className="flex items-center gap-2">
        <span className="grid size-10 place-items-center rounded-[12px] bg-primary/10 text-primary">
          <Settings2 className="size-5" />
        </span>
        <div>
          <h2 className="font-semibold">发现与安全运营</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            继续使用现有运营总控；所有路由、权重与规则均受代码边界保护。
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-2 md:grid-cols-3">
        {panelDefinitions.map((panel) => {
          const Icon = panel.icon;
          const active = activePanel === panel.key;
          return (
            <button
              key={panel.key}
              type="button"
              aria-pressed={active}
              className={cn(
                "min-h-20 rounded-[13px] border p-3 text-left",
                active
                  ? "border-primary/35 bg-primary/7"
                  : "border-border/70 hover:bg-secondary/35",
              )}
              onClick={() => router.push(`/admin?section=flags&panel=${panel.key}`)}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Icon className="size-4 text-primary" />
                {panel.title}
              </span>
              <span className="mt-1.5 block text-xs leading-5 text-muted-foreground">
                {panel.description}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

type SearchRuleDraft = {
  kind: "synonym" | "action";
  key: string;
  canonicalTarget: string;
  aliases: string;
  keywords: string;
  boost: number;
  enabled: boolean;
};

type SearchOperationsResponse = {
  algorithmVersion: string;
  retentionDays: number;
  actions: Array<{
    key: string;
    title: string;
    route: string;
    requiredCapability: string | null;
    aliases: string[];
    keywords: string[];
    boost: number;
    enabled: boolean;
    version: number;
  }>;
  synonyms: Array<{
    key: string;
    kind: "synonym";
    canonicalTarget: string;
    aliases: string[];
    keywords: string[];
    boost: number;
    enabled: boolean;
    version: number;
  }>;
  analytics: Array<{
    displayQuery: string;
    queryCount: number;
    resultCount: number;
    noResultCount: number;
    actionHitCount: number;
    topResultType: string | null;
    lastSeenAt: string;
  }>;
};

function SearchOperationsPanel() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SearchRuleDraft | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["admin", "search-operations"],
    queryFn: () =>
      apiRequest<SearchOperationsResponse>("/api/admin/search-operations"),
  });
  const update = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error("search_rule_required");
      return apiRequest("/api/admin/search-operations", {
        method: "PATCH",
        body: JSON.stringify({
          ...draft,
          aliases: draft.aliases
            .split(/[，,\n]/)
            .map((item) => item.trim())
            .filter(Boolean),
          keywords: draft.keywords
            .split(/[，,\n]/)
            .map((item) => item.trim())
            .filter(Boolean),
          reason,
          idempotencyKey: `search-rule:${crypto.randomUUID()}`,
        }),
      });
    },
    onSuccess: async () => {
      setNotice("搜索规则已保存；安全路由仍由代码白名单控制。 ");
      setDraft(null);
      setReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "search-operations"] });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const noResultQueries = (query.data?.analytics ?? []).filter(
    (item) => item.noResultCount > 0,
  );
  return (
    <>
      <AdminStatusNotice className="mt-4">{notice}</AdminStatusNotice>
      <section className="mt-4 rounded-[16px] border border-border/70 bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">搜索算法与规则</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {query.data?.algorithmVersion ?? "加载中"} · 匿名聚合保留 {query.data?.retentionDays ?? 30} 天
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              setDraft({
                kind: "synonym",
                key: `synonym:custom-${crypto.randomUUID().slice(0, 8)}`,
                canonicalTarget: "",
                aliases: "",
                keywords: "",
                boost: 0,
                enabled: true,
              })
            }
          >
            新增同义词
          </Button>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="rounded-[13px] border border-border/60 p-3">
            <h3 className="text-sm font-semibold">安全功能直达</h3>
            <div className="mt-2 divide-y divide-border/50">
              {(query.data?.actions ?? []).map((action) => (
                <button
                  key={action.key}
                  type="button"
                  className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                  onClick={() =>
                    setDraft({
                      kind: "action",
                      key: action.key,
                      canonicalTarget: action.title,
                      aliases: action.aliases.join("，"),
                      keywords: action.keywords.join("，"),
                      boost: action.boost,
                      enabled: action.enabled,
                    })
                  }
                >
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{action.title}</strong>
                    <span className="mt-1 block truncate text-[11px] text-muted-foreground">
                      {action.route} · v{action.version}
                    </span>
                  </span>
                  <span className={cn("rounded-full px-2 py-1 text-[10px] font-semibold", action.enabled ? "bg-emerald-500/10 text-emerald-700" : "bg-secondary text-muted-foreground") }>
                    {action.enabled ? "显示" : "停用"}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-[13px] border border-border/60 p-3">
            <h3 className="text-sm font-semibold">同义词</h3>
            <div className="mt-2 divide-y divide-border/50">
              {(query.data?.synonyms ?? []).length ? (
                query.data!.synonyms.map((rule) => (
                  <button
                    key={rule.key}
                    type="button"
                    className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                    onClick={() =>
                      setDraft({
                        ...rule,
                        aliases: rule.aliases.join("，"),
                        keywords: rule.keywords.join("，"),
                      })
                    }
                  >
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-sm">{rule.canonicalTarget}</strong>
                      <span className="mt-1 block truncate text-[11px] text-muted-foreground">
                        {rule.aliases.join("、") || "暂无别名"} · v{rule.version}
                      </span>
                    </span>
                  </button>
                ))
              ) : (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  当前使用代码内置校园同义词，可按需要增加运营覆盖。
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
      <section className="mt-4 rounded-[16px] border border-border/70 bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">匿名搜索聚合</h2>
          <span className="text-xs text-muted-foreground">
            无结果查询 {noResultQueries.length} 项
          </span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="text-muted-foreground">
              <tr>
                <th className="px-2 py-2">搜索词</th>
                <th className="px-2 py-2">次数</th>
                <th className="px-2 py-2">无结果</th>
                <th className="px-2 py-2">Action 命中</th>
                <th className="px-2 py-2">顶部类型</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {(query.data?.analytics ?? []).slice(0, 30).map((item) => (
                <tr key={`${item.displayQuery}:${item.lastSeenAt}`}>
                  <td className="px-2 py-2.5 font-semibold">{item.displayQuery}</td>
                  <td className="px-2 py-2.5">{item.queryCount}</td>
                  <td className="px-2 py-2.5">{item.noResultCount}</td>
                  <td className="px-2 py-2.5">{item.actionHitCount}</td>
                  <td className="px-2 py-2.5">{item.topResultType ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <MockSheet
        open={Boolean(draft)}
        title={draft?.kind === "action" ? "编辑功能直达" : "编辑搜索同义词"}
        description={draft?.kind === "action" ? "目标路由来自代码白名单，后台不能修改。" : "同义词只影响查询扩展，不创建新的内容事实。"}
        surface="solid"
        onClose={() => !update.isPending && setDraft(null)}
        footer={
          <Button
            type="button"
            className="w-full"
            disabled={!draft || !draft.canonicalTarget.trim() || reason.trim().length < 10 || update.isPending}
            onClick={() => update.mutate()}
          >
            {update.isPending ? "保存中…" : "保存版本"}
          </Button>
        }
      >
        {draft ? (
          <div className="grid gap-4">
            <label className="grid gap-1.5 text-sm font-semibold">
              标准目标
              <Input
                value={draft.canonicalTarget}
                disabled={draft.kind === "action"}
                onChange={(event) => setDraft({ ...draft, canonicalTarget: event.target.value })}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              别名（逗号或换行分隔）
              <Textarea value={draft.aliases} onChange={(event) => setDraft({ ...draft, aliases: event.target.value })} />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              关键词
              <Textarea value={draft.keywords} onChange={(event) => setDraft({ ...draft, keywords: event.target.value })} />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              有界加权（-20 至 20）
              <Input type="number" min={-20} max={20} value={draft.boost} onChange={(event) => setDraft({ ...draft, boost: Number(event.target.value) })} />
            </label>
            <label className="flex min-h-11 items-center gap-3 rounded-[11px] border border-border px-3 text-sm font-semibold">
              <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
              在搜索中显示
            </label>
            <label className="grid gap-1.5 text-sm font-semibold">
              修改原因
              <Textarea value={reason} placeholder="至少 10 个字，写入审计" onChange={(event) => setReason(event.target.value)} />
            </label>
          </div>
        ) : null}
      </MockSheet>
    </>
  );
}

type RecommendationResponse = {
  active: {
    version: number;
    algorithmVersion: string;
    weights: RecommendationWeights;
    parameters: RecommendationParameters;
    reason: string;
  };
  history: Array<{
    version: number;
    reason: string;
    status: "active" | "archived";
    createdAt: string | null;
  }>;
  explanation: Record<string, unknown> | null;
};

function RecommendationOperationsPanel() {
  const queryClient = useQueryClient();
  const [weights, setWeights] = useState(DEFAULT_RECOMMENDATION_WEIGHTS);
  const [parameters, setParameters] = useState(DEFAULT_RECOMMENDATION_PARAMETERS);
  const [reason, setReason] = useState("");
  const [mode, setMode] = useState<"restore_default" | "rollback" | null>(null);
  const [rollbackVersion, setRollbackVersion] = useState<number | undefined>();
  const [postId, setPostId] = useState("");
  const [explainPostId, setExplainPostId] = useState("");
  const [notice, setNotice] = useState("");
  const query = useQuery({
    queryKey: ["admin", "recommendation-operations", explainPostId],
    queryFn: () =>
      apiRequest<RecommendationResponse>(
        `/api/admin/recommendation-operations${explainPostId ? `?postId=${encodeURIComponent(explainPostId)}` : ""}`,
      ),
  });
  useEffect(() => {
    if (!query.data?.active) return;
    setWeights(query.data.active.weights);
    setParameters(query.data.active.parameters);
  }, [query.data?.active]);
  const save = useMutation({
    mutationFn: (operation: "update" | "restore_default" | "rollback") =>
      apiRequest("/api/admin/recommendation-operations", {
        method: "PATCH",
        body: JSON.stringify({
          mode: operation,
          weights,
          parameters,
          rollbackVersion,
          reason,
          idempotencyKey: `recommendation:${crypto.randomUUID()}`,
        }),
      }),
    onSuccess: async () => {
      setNotice("推荐配置已生成新版本，后续推荐会话将使用新配置。 ");
      setMode(null);
      setReason("");
      setRollbackVersion(undefined);
      await queryClient.invalidateQueries({ queryKey: ["admin", "recommendation-operations"] });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  return (
    <>
      <AdminStatusNotice className="mt-4">{notice}</AdminStatusNotice>
      <section className="mt-4 rounded-[16px] border border-border/70 bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">当前推荐配置</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {query.data?.active.algorithmVersion ?? "加载中"} · 配置 v{query.data?.active.version ?? "—"}
            </p>
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={reason.trim().length < 10 || save.isPending} onClick={() => setMode("restore_default")}>
              <RotateCcw className="size-4" />恢复默认
            </Button>
            <Button type="button" size="sm" disabled={reason.trim().length < 10 || save.isPending} onClick={() => save.mutate("update")}>
              保存新版本
            </Button>
          </div>
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <div className="rounded-[13px] border border-border/60 p-4">
            <h3 className="text-sm font-semibold">得分权重</h3>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(Object.keys(DEFAULT_RECOMMENDATION_WEIGHTS) as Array<keyof RecommendationWeights>).map((key) => {
                const bounds = recommendationWeightsSchema.shape[key];
                return (
                  <label key={key} className="grid gap-1 text-[11px] font-semibold text-muted-foreground">
                    {key}
                    <Input type="number" value={weights[key]} min={bounds.minValue ?? undefined} max={bounds.maxValue ?? undefined} onChange={(event) => setWeights((current) => ({ ...current, [key]: Number(event.target.value) }))} />
                  </label>
                );
              })}
            </div>
          </div>
          <div className="rounded-[13px] border border-border/60 p-4">
            <h3 className="text-sm font-semibold">有界参数</h3>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(Object.keys(DEFAULT_RECOMMENDATION_PARAMETERS) as Array<keyof RecommendationParameters>).map((key) => {
                const bounds = recommendationParametersSchema.shape[key];
                return (
                  <label key={key} className="grid gap-1 text-[11px] font-semibold text-muted-foreground">
                    {key}
                    <Input type="number" step={key === "explorationQuota" || key === "maxTypeShare" ? 0.01 : 1} value={parameters[key]} min={bounds.minValue ?? undefined} max={bounds.maxValue ?? undefined} onChange={(event) => setParameters((current) => ({ ...current, [key]: Number(event.target.value) }))} />
                  </label>
                );
              })}
            </div>
          </div>
        </div>
        <label className="mt-4 grid gap-1.5 text-sm font-semibold">
          修改原因
          <Textarea value={reason} placeholder="至少 10 个字；权重、参数和前后版本都会进入审计" onChange={(event) => setReason(event.target.value)} />
        </label>
      </section>
      <section className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-[16px] border border-border/70 bg-card p-5">
          <h2 className="font-semibold">历史版本</h2>
          <div className="mt-3 divide-y divide-border/50">
            {(query.data?.history ?? []).map((item) => (
              <div key={item.version} className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <strong className="block text-sm">配置 v{item.version}</strong>
                  <span className="mt-1 block truncate text-[11px] text-muted-foreground">{item.reason}</span>
                </span>
                {item.status === "archived" ? (
                  <Button type="button" size="sm" variant="outline" disabled={reason.trim().length < 10} onClick={() => { setRollbackVersion(item.version); setMode("rollback"); }}>
                    恢复此版本
                  </Button>
                ) : (
                  <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-700">当前</span>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-[16px] border border-border/70 bg-card p-5">
          <h2 className="font-semibold">得分解释样例</h2>
          <p className="mt-1 text-xs text-muted-foreground">输入帖子 UUID，读取最近真实推荐会话中保存的因素贡献，不重新捏造得分。</p>
          <div className="mt-3 flex gap-2">
            <Input value={postId} placeholder="帖子 UUID" onChange={(event) => setPostId(event.target.value)} />
            <Button type="button" variant="outline" onClick={() => setExplainPostId(postId.trim())}>查看</Button>
          </div>
          <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-[12px] bg-slate-950 p-3 text-[11px] leading-5 text-slate-100">
            {query.data?.explanation ? JSON.stringify(query.data.explanation, null, 2) : "尚未选择帖子，或该帖子没有进入过真实推荐会话。"}
          </pre>
        </div>
      </section>
      <MockDialog
        open={Boolean(mode)}
        variant="confirm"
        title={mode === "rollback" ? `恢复配置 v${rollbackVersion ?? "—"}` : "恢复推荐默认值"}
        description="系统会创建新的活动版本，不会覆盖或删除历史配置；确认后立即生效并写入审计。"
        onClose={() => !save.isPending && setMode(null)}
        actions={
          <>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setMode(null)}>取消</Button>
            <Button type="button" disabled={save.isPending} onClick={() => mode && save.mutate(mode)}>{save.isPending ? "处理中…" : "确认生成新版本"}</Button>
          </>
        }
      />
    </>
  );
}

type SafetyRule = {
  id?: string | null;
  key: string;
  literal: string;
  matchMode: "literal" | "regex";
  severity: "low" | "medium" | "high";
  allowlist: string[];
  scopes: Array<"post" | "comment" | "profile" | "circle" | "message">;
  category: string;
  effect: "SIGNAL" | "REVIEW" | "BLOCK";
  reasonCode: string;
  notes: string;
  enabled: boolean;
  version: number;
  createdAt?: string | null;
  updatedAt?: string | null;
  builtIn?: boolean;
};

type SafetyTestResult = {
  matched: boolean;
  matches: Array<Pick<SafetyRule, "key" | "literal" | "category" | "severity" | "effect" | "scopes">>;
};

function SafetyRulesPanel() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SafetyRule | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [effectFilter, setEffectFilter] = useState("all");
  const [sample, setSample] = useState("");
  const [sampleScope, setSampleScope] = useState<"post" | "comment" | "profile" | "circle" | "message">("post");
  const [testResult, setTestResult] = useState<SafetyTestResult | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SafetyRule | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const query = useQuery({
    queryKey: ["admin", "safety-rules"],
    queryFn: () => apiRequest<{ evaluator: string; mode: string; rules: SafetyRule[] }>("/api/admin/safety-rules"),
  });
  const update = useMutation({
    mutationFn: () => {
      if (!draft) throw new Error("safety_rule_required");
      return apiRequest("/api/admin/safety-rules", {
        method: "PATCH",
        body: JSON.stringify({ ...draft, reason, idempotencyKey: `safety-rule:${crypto.randomUUID()}` }),
      });
    },
    onSuccess: async () => {
      setNotice("安全规则已保存为新版本，后续发布和实质编辑立即生效。 ");
      setDraft(null);
      setReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "safety-rules"] });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const tester = useMutation({
    mutationFn: () =>
      apiRequest<SafetyTestResult>("/api/admin/safety-rules", {
        method: "POST",
        body: JSON.stringify({ sample, scope: sampleScope }),
      }),
    onSuccess: setTestResult,
    onError: (error) => setNotice(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: () => {
      if (!pendingDelete) throw new Error("safety_rule_required");
      return apiRequest("/api/admin/safety-rules", {
        method: "DELETE",
        body: JSON.stringify({
          key: pendingDelete.key,
          reason: deleteReason,
          idempotencyKey: `safety-rule-delete:${crypto.randomUUID()}`,
        }),
      });
    },
    onSuccess: async () => {
      setNotice("自定义安全规则已删除，并写入审计记录。");
      setPendingDelete(null);
      setDeleteReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "safety-rules"] });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });
  const filteredRules = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("zh-CN");
    return (query.data?.rules ?? []).filter((rule) => {
      if (effectFilter !== "all" && rule.effect !== effectFilter) return false;
      return !term || [rule.literal, rule.key, rule.category, rule.notes]
        .some((value) => value.toLocaleLowerCase("zh-CN").includes(term));
    });
  }, [effectFilter, query.data?.rules, search]);
  return (
    <>
      <AdminStatusNotice className="mt-4">{notice}</AdminStatusNotice>
      <section className="mt-4 rounded-[16px] border border-border/70 bg-card p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary"><FlaskConical className="size-5" /></span>
          <div><h2 className="font-semibold">规则测试</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">只在内存中测试当前启用规则，不发布、不通知用户，也不进入审核队列。</p></div>
        </div>
        <Textarea value={sample} className="mt-4 min-h-24 whitespace-pre-wrap" placeholder="粘贴一段帖子或评论样例" onChange={(event) => { setSample(event.target.value); setTestResult(null); }} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select aria-label="规则测试范围" className="min-h-10 rounded-[10px] border border-input bg-card px-3 text-sm" value={sampleScope} onChange={(event) => { setSampleScope(event.target.value as "post" | "comment" | "profile" | "circle" | "message"); setTestResult(null); }}><option value="post">帖子</option><option value="comment">评论</option><option value="profile">资料</option><option value="circle">圈子</option><option value="message">私信</option></select>
          <Button type="button" disabled={!sample.trim() || tester.isPending} onClick={() => tester.mutate()}><FlaskConical className="size-4" />{tester.isPending ? "测试中…" : "测试"}</Button>
        </div>
        {testResult ? (
          <div data-testid="safety-rule-test-result" className={cn("mt-4 rounded-[13px] border p-4", testResult.matched ? "border-destructive/25 bg-destructive/5" : "border-emerald-500/25 bg-emerald-500/5")}>
            <p className={cn("text-sm font-black", testResult.matched ? "text-destructive" : "text-emerald-700 dark:text-emerald-300")}>{testResult.matched ? `已命中 ${testResult.matches.length} 条规则` : "未命中"}</p>
            {testResult.matches.map((rule) => <div key={rule.key} className="mt-2 rounded-[10px] bg-card/80 px-3 py-2 text-xs"><strong>{rule.literal}</strong><span className="ml-2 text-muted-foreground">{rule.category} · {rule.severity} · {rule.effect}</span></div>)}
          </div>
        ) : null}
      </section>
      <section className="mt-4 rounded-[16px] border border-border/70 bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">内容安全规则中心</h2>
            <p className="mt-1 text-xs text-muted-foreground">{query.data?.evaluator ?? "content-risk-v2"} · 支持安全字面量和受限正则，所有修改均版本化审计。</p>
          </div>
          <Button type="button" size="sm" onClick={() => setDraft({ key: `custom-${crypto.randomUUID().slice(0, 8)}`, literal: "", matchMode: "literal", severity: "low", allowlist: [], scopes: ["post", "comment"], category: "community_safety", effect: "SIGNAL", reasonCode: "CUSTOM_SAFETY_SIGNAL", notes: "", enabled: true, version: 0 })}>新增规则</Button>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px]">
          <Input value={search} aria-label="搜索安全规则" placeholder="搜索关键词、规则键、分类或说明" onChange={(event) => setSearch(event.target.value)} />
          <select aria-label="筛选规则动作" className="min-h-10 rounded-[10px] border border-input bg-card px-3 text-sm" value={effectFilter} onChange={(event) => setEffectFilter(event.target.value)}><option value="all">全部动作</option><option value="BLOCK">阻止发布</option><option value="REVIEW">人工复核</option><option value="SIGNAL">风险信号</option></select>
        </div>
        <div className="mt-4 divide-y divide-border/50 rounded-[13px] border border-border/60 px-3">
          {filteredRules.map((rule) => (
            <div key={rule.key} className="flex min-h-16 w-full items-center gap-2 py-2.5">
            <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setDraft(rule)}>
              <span className={cn("rounded-full px-2 py-1 text-[10px] font-bold", rule.effect === "BLOCK" ? "bg-destructive/10 text-destructive" : rule.effect === "REVIEW" ? "bg-amber-500/12 text-amber-700" : "bg-blue-500/10 text-blue-700")}>{rule.effect}</span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate text-sm">{rule.literal}</strong>
                <span className="mt-1 block truncate text-[11px] text-muted-foreground">{rule.matchMode ?? "literal"} · {(rule.scopes ?? ["post", "comment"]).join("+")} · {rule.category} · v{rule.version}</span>
              </span>
              <span className="text-[11px] text-muted-foreground">{rule.enabled ? "启用" : "停用"}</span>
            </button>
            {rule.id && !rule.builtIn ? <Button type="button" size="icon" variant="ghost" className="size-10 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`删除规则 ${rule.literal}`} onClick={() => { setPendingDelete(rule); setDeleteReason(""); }}><Trash2 className="size-4" /></Button> : null}
            </div>
          ))}
          {!filteredRules.length ? <p className="py-8 text-center text-sm text-muted-foreground">当前筛选下没有规则。</p> : null}
        </div>
      </section>
      <MockSheet
        open={Boolean(draft)}
        title="编辑安全规则"
        description="阻止规则会即时拒绝发布；复核和信号规则继续沿用现有治理模型。"
        surface="solid"
        onClose={() => !update.isPending && setDraft(null)}
        footer={<Button type="button" className="w-full" disabled={!draft?.literal.trim() || reason.trim().length < 10 || update.isPending} onClick={() => update.mutate()}>{update.isPending ? "保存中…" : "保存规则版本"}</Button>}
      >
        {draft ? (
          <div className="grid gap-4">
            {draft.builtIn ? <p className="rounded-[10px] bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">内置安全基线：匹配内容、匹配方式和处置动作已锁定，只能停用、调整白名单或严重程度；需要换词请新增自定义规则。</p> : null}
            <label className="grid gap-1.5 text-sm font-semibold">匹配方式<select disabled={draft.builtIn} className="min-h-11 rounded-[10px] border border-input bg-card px-3 disabled:opacity-60" value={draft.matchMode ?? "literal"} onChange={(event) => setDraft({ ...draft, matchMode: event.target.value as SafetyRule["matchMode"] })}><option value="literal">字面量</option><option value="regex">受限正则</option></select></label>
            <label className="grid gap-1.5 text-sm font-semibold">匹配内容<Input value={draft.literal} maxLength={80} disabled={draft.builtIn} onChange={(event) => setDraft({ ...draft, literal: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">适用范围<span className="flex min-h-11 flex-wrap items-center gap-4 rounded-[10px] border border-input px-3">{([["post", "帖子"], ["comment", "评论"], ["profile", "资料"], ["circle", "圈子"], ["message", "私信"]] as const).map(([scope, label]) => (<span key={scope} className="flex items-center gap-2"><input type="checkbox" checked={(draft.scopes ?? []).includes(scope)} onChange={(event) => setDraft({ ...draft, scopes: event.target.checked ? [...new Set([...(draft.scopes ?? []), scope])] : (draft.scopes ?? []).filter((item) => item !== scope) })} />{label}</span>))}</span></label>
            <label className="grid gap-1.5 text-sm font-semibold">严重程度<select className="min-h-11 rounded-[10px] border border-input bg-card px-3" value={draft.severity ?? "medium"} onChange={(event) => setDraft({ ...draft, severity: event.target.value as SafetyRule["severity"] })}><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></label>
            <label className="grid gap-1.5 text-sm font-semibold">白名单词（逗号分隔）<Input value={(draft.allowlist ?? []).join("，")} onChange={(event) => setDraft({ ...draft, allowlist: event.target.value.split(/[，,]/).map((item) => item.trim()).filter(Boolean) })} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">分类键<Input value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">处理动作<select disabled={draft.builtIn} className="min-h-11 rounded-[10px] border border-input bg-card px-3 disabled:opacity-60" value={draft.effect} onChange={(event) => setDraft({ ...draft, effect: event.target.value as SafetyRule["effect"] })}><option value="SIGNAL">SIGNAL · 增加风险分</option><option value="REVIEW">REVIEW · 进入人工复核</option><option value="BLOCK">BLOCK · 阻止发布并给出友好提示</option></select></label>
            <label className="grid gap-1.5 text-sm font-semibold">原因代码<Input value={draft.reasonCode} disabled={draft.builtIn} onChange={(event) => setDraft({ ...draft, reasonCode: event.target.value.toUpperCase() })} /></label>
            <label className="grid gap-1.5 text-sm font-semibold">运营说明<Textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
            <label className="flex min-h-11 items-center gap-3 rounded-[11px] border border-border px-3 text-sm font-semibold"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />启用规则</label>
            <label className="grid gap-1.5 text-sm font-semibold">修改原因<Textarea value={reason} placeholder="至少 10 个字，写入审计" onChange={(event) => setReason(event.target.value)} /></label>
          </div>
        ) : null}
      </MockSheet>
      <MockDialog
        open={Boolean(pendingDelete)}
        variant="confirm"
        title="删除这条自定义安全规则？"
        description="删除后立即停止匹配。内置安全基线不能删除，只能通过版本化配置停用；本操作会写入审计。"
        onClose={() => !remove.isPending && setPendingDelete(null)}
        actions={<><Button type="button" variant="outline" disabled={remove.isPending} onClick={() => setPendingDelete(null)}>取消</Button><Button type="button" variant="destructive" disabled={deleteReason.trim().length < 10 || remove.isPending} onClick={() => remove.mutate()}>{remove.isPending ? "删除中…" : "确认删除"}</Button></>}
      >
        <p className="mb-3 text-sm font-semibold">{pendingDelete?.literal}</p>
        <Textarea value={deleteReason} className="min-h-24" placeholder="至少 10 个字，说明删除原因" onChange={(event) => setDeleteReason(event.target.value)} />
      </MockDialog>
    </>
  );
}

export function ServerAdminDiscoveryOperations({
  activePanel,
}: {
  activePanel?: string | null;
}) {
  const resolved = panelDefinitions.some((panel) => panel.key === activePanel)
    ? (activePanel as DiscoveryPanel)
    : null;
  return (
    <div>
      <PanelNavigation activePanel={resolved} />
      {resolved === "search" ? <SearchOperationsPanel /> : null}
      {resolved === "recommendation" ? <RecommendationOperationsPanel /> : null}
      {resolved === "safety" ? <SafetyRulesPanel /> : null}
    </div>
  );
}
