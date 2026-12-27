"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, CircleDashed, MailCheck, RefreshCw, ShieldCheck } from "lucide-react";
import { Activity } from "lucide-react";

import { AdminPageHeader } from "@/components/admin-shell";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import type { EmailDeliveryAdminViewModel, EmailDeliveryStatus } from "@/lib/email-delivery-admin";
import type { SiteMonitorState } from "@/lib/server/site-monitor-status";
import type { SystemHealthViewModel } from "@/lib/system-health";

const monitorLabels: Record<string, string> = {
  public_ready: "公网站点就绪",
  local_ready: "本机站点就绪",
  services: "站点与扫描服务",
  release: "应用版本一致",
  disk: "服务器磁盘空间",
  backup: "数据库与灾备快照",
  certificate: "HTTPS 证书有效期",
  memory: "服务器内存占用",
  cpu: "服务器 CPU 占用",
  load: "服务器负载",
  moderation_queue: "后台待审队列",
  http_5xx: "公网 5xx 错误率",
};
import { AdminOperationalSnapshotView } from "@/components/admin-operational-snapshot";

const statusMeta = {
  healthy: { label: "正常", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", Icon: CheckCircle2 },
  degraded: { label: "异常", className: "bg-destructive/10 text-destructive", Icon: AlertTriangle },
  unconfigured: { label: "未配置", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300", Icon: CircleDashed },
};

const deliveryStatusLabel: Record<EmailDeliveryStatus, string> = {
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

const purposeLabel: Record<string, string> = {
  account: "注册验证",
  campus_identity: "校园邮箱核验",
  password_reset: "密码重置",
  security: "安全通知",
  deletion: "账号注销",
  mfa: "后台 MFA",
};

export function ServerAdminSystemStatusClient() {
  const query = useQuery({
    queryKey: ["admin", "system-status"],
    queryFn: () => apiRequest<SystemHealthViewModel>("/api/admin/system-status"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const deliveryQuery = useQuery({
    queryKey: ["admin", "email-deliveries"],
    queryFn: () => apiRequest<EmailDeliveryAdminViewModel>("/api/admin/email-deliveries"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const monitor: SiteMonitorState | undefined = query.data?.monitor;
  return (
    <main className="min-w-0 px-4 pb-16 pt-5 sm:px-6 lg:px-8 lg:pt-7">
      <div className="mx-auto max-w-[1120px]">
        <AdminPageHeader eyebrow="可用性与依赖" title="系统状态" description="检查数据库、媒体、邮件、任务、支付、推广、错误监控与站外应急控制；不展示任何密钥或隐私数据。" />
        <div className="mt-5 flex items-center justify-between rounded-[16px] border border-border/70 bg-card px-4 py-3">
          <p className="text-sm text-muted-foreground">{query.data?.note ?? "正在检查服务依赖…"}</p>
          <Button type="button" variant="outline" size="sm" disabled={query.isFetching || deliveryQuery.isFetching} onClick={() => void Promise.all([query.refetch(), deliveryQuery.refetch()])}><RefreshCw className={`size-4 ${query.isFetching || deliveryQuery.isFetching ? "animate-spin" : ""}`} />刷新</Button>
        </div>
        {query.isError ? <p className="mt-4 rounded-[14px] bg-destructive/10 p-4 text-sm text-destructive">状态检查失败；若数据库不可用，请直接使用托管平台的站外应急开关。</p> : null}
        <section className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(query.data?.items ?? []).map((item) => {
            const meta = statusMeta[item.status];
            const Icon = meta.Icon;
            return (
              <article key={item.key} className="rounded-[16px] border border-border/70 bg-card p-4">
                <div className="flex items-center gap-3"><span className={`grid size-10 place-items-center rounded-[12px] ${meta.className}`}><Icon className="size-4.5" /></span><div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">{item.label}</h2><span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.className}`}>{meta.label}</span></div></div>
                <p className="mt-3 text-xs leading-5 text-muted-foreground">{item.summary}</p>
                <time className="mt-3 block text-[10px] text-muted-foreground">检查于 {new Date(item.checkedAt).toLocaleTimeString("zh-CN")}</time>
              </article>
            );
          })}
        </section>
        {query.data?.operations ? <div className="mt-6"><AdminOperationalSnapshotView snapshot={query.data.operations} /></div> : null}
        <section className="mt-5 rounded-[16px] border border-border/70 bg-card p-4 sm:p-5" data-site-monitor>
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary"><Activity className="size-4.5" /></span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">站点自检（告警邮件已关闭）</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">运维监控每 5 分钟跑一次，结果只写在这里，不再发邮件。任一项标红即表示需要处理；恢复后会自动回到正常。</p>
            </div>
          </div>
          {monitor?.available === true ? (
            <>
              <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {monitor.status.checks.map((check) => (
                  <div key={check.key} className={`rounded-[12px] border px-3 py-2.5 text-xs ${check.ok ? "border-emerald-500/25 bg-emerald-500/5" : "border-destructive/35 bg-destructive/5"}`}>
                    <p className="flex items-center gap-1.5 font-medium text-foreground">
                      {check.ok ? <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" /> : <AlertTriangle className="size-3.5 text-destructive" />}
                      {monitorLabels[check.key] ?? check.key}
                    </p>
                    <p className={`mt-1 ${check.ok ? "text-muted-foreground" : "text-destructive"}`}>{check.ok ? "正常" : check.urgent ? "异常（紧急）" : "异常"}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                <span>检查于 {new Date(monitor.status.generatedAt).toLocaleString("zh-CN", { hour12: false })}</span>
                <span>版本 {monitor.status.release.slice(0, 12) || "未知"}</span>
                <span>{monitor.status.incident ? "当前有未恢复的故障" : "当前无故障"}</span>
              </div>
            </>
          ) : (
            <p className="mt-4 rounded-[12px] bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
              {monitor?.available === false && monitor.reason === "invalid"
                ? "监控状态文件格式异常，请检查生产主机上的监控脚本。"
                : "尚未读取到监控状态文件；如果刚关闭告警邮件，需要等下一轮监控（5 分钟内）生成。"}
            </p>
          )}
        </section>
        <section className="mt-5 rounded-[16px] border border-border/70 bg-card p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary"><MailCheck className="size-4.5" /></span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">邮件投递回执</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">仅展示脱敏收件人、邮件类型、Provider 邮件 ID 和投递结果，不保存验证码明文。</p>
            </div>
          </div>
          {deliveryQuery.data && !deliveryQuery.data.webhookConfigured ? <p className="mt-4 rounded-[12px] bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">邮件发送仍可用，但 Resend 签名回执尚未完成绑定；暂时只能确认 Provider 已接受请求，不能判断最终投递结果。</p> : null}
          {deliveryQuery.isError ? <p className="mt-4 rounded-[12px] bg-destructive/10 px-3 py-2.5 text-xs text-destructive">邮件投递记录加载失败，请检查数据库迁移与后台权限。</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {(Object.entries(deliveryQuery.data?.counts24h ?? {}) as Array<[EmailDeliveryStatus, number]>).map(([status, total]) => <span key={status} className="rounded-full bg-secondary px-2.5 py-1 text-[11px] text-muted-foreground">{deliveryStatusLabel[status]} {total}</span>)}
          </div>
          <div className="mt-4 grid gap-2.5">
            {(deliveryQuery.data?.items ?? []).map((item) => (
              <article key={item.id} className="grid gap-2 rounded-[12px] border border-border/60 bg-background/55 px-3 py-3 text-xs sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0"><p className="font-medium text-foreground">{item.recipientMasked} · {purposeLabel[item.purpose] ?? item.purpose}</p><p className="mt-1 text-muted-foreground">匿名标识 {item.anonymousRecipientId} · {item.recipientDomain}</p></div>
                <div className="min-w-0 text-muted-foreground"><p className="font-medium text-foreground">{deliveryStatusLabel[item.status]}</p><p className="mt-1 break-all font-mono text-[10px]" title={item.providerMessageId ?? undefined}>{item.providerMessageId ? `ID ${item.providerMessageId}` : "等待 Provider ID"}</p>{item.failureReason ? <p className="mt-1 break-words text-amber-700 dark:text-amber-300">{item.failureReason}</p> : null}</div>
                <time className="text-muted-foreground sm:text-right">{new Date(item.requestedAt).toLocaleString("zh-CN", { hour12: false })}</time>
              </article>
            ))}
            {deliveryQuery.isSuccess && deliveryQuery.data.items.length === 0 ? <p className="rounded-[12px] bg-secondary/45 px-3 py-4 text-center text-xs text-muted-foreground">暂无邮件投递记录；新发送的验证码和安全通知会显示在这里。</p> : null}
          </div>
        </section>
        <section className="mt-5 rounded-[16px] border border-border/70 bg-card p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-sky-500/10 text-sky-700 dark:text-sky-300"><ShieldCheck className="size-4.5" /></span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold">注册与临时限制</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">按邮箱或账号、当前设备和共享网络分层保护；共享校园网络只使用较高阈值的粗粒度防滥用。</p>
            </div>
          </div>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-[12px] bg-secondary/45 px-3 py-3"><p className="text-[11px] text-muted-foreground">新用户注册</p><p className="mt-1 text-sm font-semibold">{query.data?.registrationOpen ? "开放" : "关闭"}</p></div>
            <div className="rounded-[12px] bg-secondary/45 px-3 py-3"><p className="text-[11px] text-muted-foreground">验证码重发间隔</p><p className="mt-1 text-sm font-semibold">{query.data?.rateLimits?.verificationResendIntervalSeconds ?? "—"} 秒</p></div>
            <div className="rounded-[12px] bg-secondary/45 px-3 py-3"><p className="text-[11px] text-muted-foreground">限制触发 / 近 24 小时 429</p><p className="mt-1 text-sm font-semibold">{query.data?.rateLimits?.activeTemporaryRestrictions ?? 0} / {query.data?.rateLimits?.recent429Total24h ?? 0}</p></div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {(query.data?.rateLimits?.policies ?? []).map((policy) => (
              <div key={policy.id} className="rounded-[12px] border border-border/55 px-3 py-2.5 text-xs">
                <p className="font-medium text-foreground">{policy.label}</p>
                <p className="mt-1 text-muted-foreground">{policy.limit} 次 / {policy.windowSeconds >= 3600 ? `${policy.windowSeconds / 3600} 小时` : `${policy.windowSeconds / 60} 分钟`}</p>
              </div>
            ))}
          </div>
          {(query.data?.rateLimits?.recent429ByPolicy.length ?? 0) > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {query.data?.rateLimits?.recent429ByPolicy.map((item) => <span key={item.id} className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-800 dark:text-amber-200">{item.label} · {item.count}</span>)}
            </div>
          ) : <p className="mt-4 text-xs text-muted-foreground">近 24 小时没有记录到 429 限制响应。</p>}
          <p className="mt-4 text-[11px] leading-5 text-muted-foreground">此处只显示聚合次数与安全策略，不展示验证码、密码、完整邮箱或可识别用户信息。</p>
        </section>
        <section className="mt-5 rounded-[16px] border border-amber-200 bg-amber-50/60 p-4 text-sm leading-6 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-100">
          数据库故障时，本页和站内按钮也可能不可用。正式部署必须把 <strong>EMERGENCY_CONTROL_URL</strong> 连接到 CDN / 托管平台的 Edge Config 或 KV，并在平台控制台保留独立恢复流程。
        </section>
      </div>
    </main>
  );
}
