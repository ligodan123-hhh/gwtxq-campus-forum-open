"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Award, BadgeCheck, LoaderCircle, Search, Sparkles, Trash2 } from "lucide-react";

import { MockDialog } from "@/components/mock-dialog";
import { adminToast, AdminPill, AdminTableEmpty } from "@/components/admin-polish";
import { Button } from "@/components/ui/button";
import { CampusDateField } from "@/components/ui/campus-date-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StaffAccountsPanel } from "@/components/staff-accounts-panel";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type { BadgeDefinition } from "@/lib/badges";
import { campusDateInputToIso } from "@/lib/campus-time";
import type { EntitlementViewModel, GrowthEventViewModel, GrowthSummaryViewModel } from "@/lib/identity-recognition";

type Subject = { id: string; handle: string; nickname: string };
type BadgeGrant = {
  id: string;
  badgeId: string;
  status: "active" | "expired" | "revoked";
  sourceType: string;
  grantedAt: string;
  expiresAt: string | null;
  revokedReason: string;
};
type BadgeResponse = {
  definitions: BadgeDefinition[];
  candidates?: Array<{ id: string; handle: string; nickname: string | null }>;
  subject: Subject | null;
  grants: BadgeGrant[];
  audit: Array<{ id: string; action: string; reason: string; createdAt: string }>;
};
type GrowthResponse = { subject: Subject | null; summary: GrowthSummaryViewModel | null; events: GrowthEventViewModel[] };
type EntitlementResponse = { subject: Subject | null; entitlements: EntitlementViewModel[] };

function message(error: unknown) {
  return error instanceof ApiClientError ? error.message : "操作失败，请稍后重试。";
}

function dateText(value: string | null) {
  if (!value) return "长期有效";
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
}

function LookupBar({ value, onChange, onSearch, loading }: { value: string; onChange: (value: string) => void; onSearch: () => void; loading: boolean }) {
  return (
    <div className="flex max-w-xl gap-2">
      <Input value={value} placeholder="输入 @用户名" onChange={(event) => onChange(event.target.value.replace(/^@/, ""))} onKeyDown={(event) => { if (event.key === "Enter") onSearch(); }} />
      <Button type="button" className="min-h-11 rounded-[12px]" disabled={!value.trim() || loading} onClick={onSearch}>{loading ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />}查询</Button>
    </div>
  );
}

export function ServerAdminRecognitionClient({ section, staffRole }: { section: "badges" | "roles" | "growth"; staffRole: "admin" | "reviewer" }) {
  if (section === "roles")
    return <StaffAccountsPanel canManage={staffRole === "admin"} />;
  if (section === "growth") return <GrowthAuditPanel staffRole={staffRole} />;
  return <BadgeLifecyclePanel staffRole={staffRole} />;
}

function BadgeLifecyclePanel({ staffRole }: { staffRole: "admin" | "reviewer" }) {
  const [handle, setHandle] = useState("");
  const [queryHandle, setQueryHandle] = useState("");
  const [selectedBadgeId, setSelectedBadgeId] = useState("");
  const [reason, setReason] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [entitlementKey, setEntitlementKey] = useState("profile.theme_pack");
  const [notice, setNotice] = useState("");
  const [revokeGrant, setRevokeGrant] = useState<BadgeGrant | null>(null);
  const [revokeEntitlement, setRevokeEntitlement] =
    useState<EntitlementViewModel | null>(null);
  const badges = useQuery({ queryKey: ["admin", "badges", queryHandle], queryFn: () => apiRequest<BadgeResponse>(`/api/admin/badges${queryHandle ? `?user=${encodeURIComponent(queryHandle)}` : ""}`) });
  const [batchQuery, setBatchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const candidateQuery = useQuery({
    queryKey: ["admin", "badges", "candidates", batchQuery],
    queryFn: () => apiRequest<BadgeResponse>(`/api/admin/badges?q=${encodeURIComponent(batchQuery)}`),
    enabled: batchQuery.trim().length > 0,
  });
  const entitlements = useQuery({ queryKey: ["admin", "entitlements", queryHandle], queryFn: () => apiRequest<EntitlementResponse>(`/api/admin/entitlements?user=${encodeURIComponent(queryHandle)}`), enabled: Boolean(queryHandle) });
  const refresh = async () => { await Promise.all([badges.refetch(), entitlements.refetch()]); };
  const badgeMutation = useMutation({
    mutationFn: (input: { action: "grant" | "revoke"; badgeId: string }) => apiRequest("/api/admin/badges", { method: "POST", body: JSON.stringify({ ...input, userId: badges.data?.subject?.id, reason, expiresAt: expiresAt ? campusDateInputToIso(expiresAt, "end") : null }) }),
    onSuccess: async (_data, variables) => { adminToast(variables.action === "grant" ? "徽章已授予并写入审计。" : "徽章已撤销并写入审计。"); setReason(""); setRevokeGrant(null); await refresh(); },
    onError: (error) => { setNotice(message(error)); adminToast(message(error), "danger"); },
  });
  const batchMutation = useMutation({
    mutationFn: () => apiRequest<{ succeeded: number; failed: unknown[] }>("/api/admin/badges", { method: "POST", body: JSON.stringify({ action: "grant_batch", userIds: selectedIds, badgeId: selectedBadgeId, reason, expiresAt: expiresAt ? campusDateInputToIso(expiresAt, "end") : null }) }),
    onSuccess: async (data: { succeeded: number; failed: unknown[] }) => { adminToast(`批量授予完成：成功 ${data.succeeded} 个，失败 ${data.failed.length} 个。`); setSelectedIds([]); await badges.refetch(); },
    onError: (error) => { adminToast(message(error), "danger"); },
  });
  const entitlementMutation = useMutation({
    mutationFn: (input: { action: "grant"; key: string } | { action: "revoke"; entitlementId: string }) => apiRequest("/api/admin/entitlements", { method: "POST", body: JSON.stringify(input.action === "grant" ? { ...input, userId: badges.data?.subject?.id, quantity: 1, reason } : { ...input, reason }) }),
    onSuccess: async () => { adminToast("功能权益已更新并写入审计。"); setReason(""); setRevokeEntitlement(null); await refresh(); },
    onError: (error) => { setNotice(message(error)); adminToast(message(error), "danger"); },
  });
  const definitions = badges.data?.definitions ?? [];
  const manualDefinitions = definitions.filter((item) => item.grantMode === "manual");
  useEffect(() => { if (!selectedBadgeId && manualDefinitions[0]) setSelectedBadgeId(manualDefinitions[0].id); }, [manualDefinitions, selectedBadgeId]);
  const definitionById = useMemo(() => new Map(definitions.map((item) => [item.id, item])), [definitions]);
  return (
    <AdminPanel icon={<Award className="size-5" />} eyebrow="身份与成长" title="徽章与功能权益" description="人工操作只作用于允许人工授予的徽章和独立权益记录；身份、角色和自动成长徽章仍由真实事实派生。">
      <LookupBar value={handle} onChange={setHandle} loading={badges.isFetching} onSearch={() => setQueryHandle(handle.trim().toLowerCase())} />
      {notice ? <p role="status" className="mt-3 rounded-[12px] bg-primary/10 p-3 text-sm text-primary">{notice}</p> : null}
<section className="mt-4 rounded-[16px] border border-border/60 bg-card p-4">
  <h2 className="font-bold">批量授予徽章</h2>
  <p className="mt-1 text-xs text-muted-foreground">搜索用户名/昵称，多选后向同一批用户授予上方选中的人工徽章，每人各自写入审计。</p>
  <div className="mt-3 flex max-w-xl gap-2">
    <Input value={batchQuery} placeholder="输入 @用户名 或昵称关键字" onChange={(e) => setBatchQuery(e.target.value)} />
    <Button type="button" variant="outline" onClick={() => { setSelectedIds([]); void candidateQuery.refetch(); }} disabled={!batchQuery.trim()}>搜索</Button>
  </div>
  <div className="mt-3 max-h-56 overflow-auto divide-y divide-border/55">
    {(candidateQuery.data?.candidates ?? []).length ? candidateQuery.data!.candidates!.map((c) => (
      <label key={c.id} className="flex min-h-11 items-center gap-3 py-2 text-sm">
        <input type="checkbox" checked={selectedIds.includes(c.id)} onChange={(e) => setSelectedIds((prev) => e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id))} />
        <strong>@{c.handle}</strong><span className="text-muted-foreground">{c.nickname ?? ""}</span>
      </label>
    )) : <p className="py-3 text-xs text-muted-foreground">输入关键字后在此选择用户（最多 20 条候选）。</p>}
  </div>
  {!badges.data?.subject ? (
    <Textarea value={reason} className="mt-3 min-h-16" placeholder="填写可追溯的批量授予理由（至少 4 个字）" onChange={(event) => setReason(event.target.value)} />
  ) : null}
  <Button type="button" className="mt-3" disabled={staffRole !== "admin" || !selectedBadgeId || selectedIds.length === 0 || reason.trim().length < 4 || batchMutation.isPending} onClick={() => batchMutation.mutate()}>向 {selectedIds.length} 位用户授予「{definitionById.get(selectedBadgeId)?.name ?? selectedBadgeId}」</Button>
</section>
      {badges.data?.subject ? <><div className="mt-5 flex flex-wrap items-center gap-2"><strong>{badges.data.subject.nickname}</strong><span className="text-sm text-muted-foreground">@{badges.data.subject.handle}</span></div>
        <div className="mt-4 grid gap-5 xl:grid-cols-2">
          <section className="rounded-[16px] border border-border/60 bg-card p-4"><h2 className="font-bold">当前徽章</h2><div className="mt-3 divide-y divide-border/55">{badges.data.grants.length ? badges.data.grants.map((grant) => <div key={grant.id} className="flex min-h-16 items-center gap-3 py-3"><span className="grid size-10 place-items-center rounded-[12px] bg-secondary text-primary"><BadgeCheck className="size-5" /></span><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{definitionById.get(grant.badgeId)?.name ?? grant.badgeId}</strong><span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground"><AdminPill tone={grant.status === "active" ? "success" : grant.status === "revoked" ? "danger" : "neutral"}>{grant.status}</AdminPill>{grant.sourceType} · {dateText(grant.expiresAt)}</span></span>{staffRole === "admin" && grant.status === "active" && definitionById.get(grant.badgeId)?.grantMode === "manual" ? <Button type="button" variant="ghost" size="icon" className="text-destructive" aria-label="撤销徽章" onClick={() => setRevokeGrant(grant)}><Trash2 className="size-4" /></Button> : null}</div>) : <AdminTableEmpty title="暂无徽章记录" description="该用户还没有获得任何徽章，可在右侧人工授予。" />}</div></section>
          <section className="rounded-[16px] border border-border/60 bg-card p-4"><h2 className="font-bold">人工授予</h2><p className="mt-1 text-xs text-muted-foreground">优质贡献者、创始成员等明确人工荣誉可在此授予。</p><div className="mt-3 grid grid-cols-2 gap-2">{manualDefinitions.map((item) => <button key={item.id} type="button" aria-pressed={selectedBadgeId === item.id} className={`min-h-12 rounded-[12px] border px-3 text-left text-sm font-semibold ${selectedBadgeId === item.id ? "border-primary bg-primary/10 text-primary" : "border-border"}`} onClick={() => setSelectedBadgeId(item.id)}>{item.name}</button>)}</div><Textarea value={reason} className="mt-3 min-h-20" placeholder="填写可追溯的授予或撤销理由" onChange={(event) => setReason(event.target.value)} /><CampusDateField label="徽章到期日期（可选）" value={expiresAt} wrapperClassName="mt-2" description="有效至所选日期的北京时间 23:59:59。" onValueChange={setExpiresAt} /><Button type="button" className="mt-3 w-full" disabled={staffRole !== "admin" || !selectedBadgeId || reason.trim().length < 4 || badgeMutation.isPending} onClick={() => badgeMutation.mutate({ action: "grant", badgeId: selectedBadgeId })}>授予所选徽章</Button></section>
        </div>
        <section className="mt-5 rounded-[16px] border border-border/60 bg-card p-4"><h2 className="font-bold">功能权益</h2><p className="mt-1 text-xs text-muted-foreground">仅能授予受控的外观权益。认证、成长、圈子名额和社区角色都不能从这里发放。</p><div className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_180px_auto]"><select value={entitlementKey} aria-label="权益类型" className="min-h-11 rounded-[11px] border border-input bg-background px-3 text-sm" onChange={(event) => setEntitlementKey(event.target.value)}><option value="profile.theme_pack">主页主题包</option><option value="chat.theme_pack">聊天主题包</option></select><span className="flex min-h-11 items-center rounded-[11px] bg-secondary px-3 text-sm">数量 1</span><Button type="button" disabled={staffRole !== "admin" || reason.trim().length < 4} onClick={() => entitlementMutation.mutate({ action: "grant", key: entitlementKey })}>授予权益</Button></div><div className="mt-3 flex flex-wrap gap-2">{entitlements.data?.entitlements.map((item) => <span key={item.id} className="inline-flex min-h-10 items-center gap-2 rounded-[11px] bg-secondary px-3 text-xs"><strong>{item.key}</strong><span>{item.status}</span>{staffRole === "admin" && item.status === "active" ? <button type="button" className="min-h-9 px-1 text-destructive" aria-label={`撤销 ${item.key}`} onClick={() => { setReason(""); setRevokeEntitlement(item); }}>撤销</button> : null}</span>)}</div></section>
      </> : queryHandle && !badges.isLoading ? <p className="mt-8 text-sm text-muted-foreground">查询用户后可查看徽章、审计与功能权益。</p> : null}
      <MockDialog open={Boolean(revokeGrant)} variant="confirm" title="撤销这枚徽章？" description="撤销会立即清理公开展示位，并保留完整审计记录。" onClose={() => setRevokeGrant(null)} actions={<><Button type="button" variant="outline" onClick={() => setRevokeGrant(null)}>取消</Button><Button type="button" variant="destructive" disabled={!revokeGrant || reason.trim().length < 4} onClick={() => revokeGrant && badgeMutation.mutate({ action: "revoke", badgeId: revokeGrant.badgeId })}>确认撤销</Button></>}><Textarea value={reason} className="mt-3 min-h-20" placeholder="填写撤销原因（至少 4 个字）" onChange={(event) => setReason(event.target.value)} /></MockDialog>
      <MockDialog open={Boolean(revokeEntitlement)} variant="confirm" title="撤销这项功能权益？" description="撤销会立即改变真实权限；公开徽章仅作为展示凭证。" onClose={() => setRevokeEntitlement(null)} actions={<><Button type="button" variant="outline" onClick={() => setRevokeEntitlement(null)}>取消</Button><Button type="button" variant="destructive" disabled={!revokeEntitlement || reason.trim().length < 4 || entitlementMutation.isPending} onClick={() => revokeEntitlement && entitlementMutation.mutate({ action: "revoke", entitlementId: revokeEntitlement.id })}>确认撤销</Button></>}><Textarea value={reason} className="mt-3 min-h-20" placeholder="填写撤销原因（至少 4 个字）" onChange={(event) => setReason(event.target.value)} /></MockDialog>
    </AdminPanel>
  );
}

function GrowthAuditPanel({ staffRole }: { staffRole: "admin" | "reviewer" }) {
  const [handle, setHandle] = useState("");
  const [queryHandle, setQueryHandle] = useState("");
  const [points, setPoints] = useState("5");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRevoke, setPendingRevoke] =
    useState<GrowthEventViewModel | null>(null);
  const query = useQuery({ queryKey: ["admin", "growth", queryHandle], queryFn: () => apiRequest<GrowthResponse>(`/api/admin/growth?user=${encodeURIComponent(queryHandle)}`), enabled: Boolean(queryHandle) });
  const mutate = useMutation({ mutationFn: (input: { action: "adjust"; userId: string; points: number } | { action: "revoke_event"; eventId: string }) => apiRequest("/api/admin/growth", { method: "POST", body: JSON.stringify({ ...input, reason }) }), onSuccess: async () => { adminToast("成长记录已纠正并重新计算汇总。"); setReason(""); setPendingRevoke(null); await query.refetch(); }, onError: (error) => { setNotice(message(error)); adminToast(message(error), "danger"); } });
  return <AdminPanel icon={<Sparkles className="size-5" />} eyebrow="可信成长" title="成长事件审计" description="成长值来自不可变事实事件；纠正会使来源事件失效并重算，不允许直接覆盖用户总分。"><LookupBar value={handle} onChange={setHandle} loading={query.isFetching} onSearch={() => setQueryHandle(handle.trim().toLowerCase())} />{notice ? <p role="status" className="mt-3 text-sm text-destructive">{notice}</p> : null}{query.data?.subject && query.data.summary ? <><section className="mt-5 grid gap-3 rounded-[16px] border border-border/60 bg-card p-4 sm:grid-cols-3"><div><p className="text-xs text-muted-foreground">用户</p><strong>{query.data.subject.nickname}</strong><p className="text-xs text-muted-foreground">@{query.data.subject.handle}</p></div><div><p className="text-xs text-muted-foreground">成长阶段</p><strong className="text-xl">{query.data.summary.stage}</strong></div><div><p className="text-xs text-muted-foreground">精确成长值（内部）</p><strong className="text-xl tabular-nums">{query.data.summary.score}</strong></div></section>{staffRole === "admin" ? <div className="mt-4 grid max-w-2xl gap-2 sm:grid-cols-[100px_minmax(0,1fr)_auto]"><Input type="number" min={1} max={100} value={points} onChange={(event) => setPoints(event.target.value)} /><Input value={reason} placeholder="纠正理由（写入审计）" onChange={(event) => setReason(event.target.value)} /><Button type="button" disabled={reason.trim().length < 4 || mutate.isPending} onClick={() => mutate.mutate({ action: "adjust", userId: query.data!.subject!.id, points: Number(points) })}>增加纠正事件</Button></div> : null}<div className="mt-5 overflow-hidden rounded-[16px] border border-border/60 bg-card">{query.data.events.map((event, index) => <div key={event.id} className={`flex min-h-16 items-center gap-3 px-4 py-3 ${index ? "border-t border-border/55" : ""}`}><span className={`grid size-10 shrink-0 place-items-center rounded-[12px] font-black ${event.revokedAt ? "bg-secondary text-muted-foreground" : "bg-primary/10 text-primary"}`}>+{event.points}</span><span className="min-w-0 flex-1"><strong className="block text-sm">{event.description}</strong><span className="mt-1 block text-xs text-muted-foreground">{event.type} · {dateText(event.occurredAt)}{event.revokedAt ? ` · 已失效：${event.revokedReason}` : ""}</span></span>{staffRole === "admin" && !event.revokedAt ? <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => { setReason(""); setPendingRevoke(event); }}>使其失效</Button> : null}</div>)}</div><MockDialog open={Boolean(pendingRevoke)} variant="confirm" title="使这条成长记录失效？" description="用户成长值会按剩余有效事件重新计算，原记录和纠正原因仍会保留。" onClose={() => setPendingRevoke(null)} actions={<><Button type="button" variant="outline" onClick={() => setPendingRevoke(null)}>取消</Button><Button type="button" variant="destructive" disabled={!pendingRevoke || reason.trim().length < 4 || mutate.isPending} onClick={() => pendingRevoke && mutate.mutate({ action: "revoke_event", eventId: pendingRevoke.id })}>确认失效</Button></>}><Textarea value={reason} className="mt-3 min-h-20" placeholder="填写纠正原因（至少 4 个字）" onChange={(event) => setReason(event.target.value)} /></MockDialog></> : null}</AdminPanel>;
}

function AdminPanel({ icon, eyebrow, title, description, children }: { icon: ReactNode; eyebrow: string; title: string; description: string; children: ReactNode }) {
  return <main className="min-w-0 px-4 pb-16 pt-6 sm:px-6 lg:px-8"><header className="flex max-w-3xl items-start gap-3"><span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-primary/10 text-primary">{icon}</span><div><p className="text-xs font-semibold text-primary">{eyebrow}</p><h1 className="mt-1 text-2xl font-black">{title}</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p></div></header><div className="mt-6">{children}</div></main>;
}
