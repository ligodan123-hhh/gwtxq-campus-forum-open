import {
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Database,
  HardDrive,
  MemoryStick,
  ServerCog,
} from "lucide-react";

import type {
  AdminOperationalAvailabilityReason,
  AdminOperationalSnapshot,
  AdminOperationalState,
} from "@/lib/system-health";
import { cn } from "@/lib/utils";

const stateMeta: Record<
  AdminOperationalState,
  { label: string; className: string; Icon: typeof CheckCircle2 }
> = {
  healthy: {
    label: "正常",
    className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    Icon: CheckCircle2,
  },
  attention: {
    label: "注意",
    className: "bg-amber-500/10 text-amber-800 dark:text-amber-200",
    Icon: CircleAlert,
  },
  failed: {
    label: "异常",
    className: "bg-destructive/10 text-destructive",
    Icon: CircleAlert,
  },
  unavailable: {
    label: "不可读取",
    className: "bg-secondary text-muted-foreground",
    Icon: CircleDashed,
  },
};

function bytes(value: number | null) {
  if (value == null) return "—";
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let result = value / 1024;
  let index = 0;
  while (result >= 1024 && index < units.length - 1) {
    result /= 1024;
    index += 1;
  }
  return `${result >= 10 ? result.toFixed(1) : result.toFixed(2)} ${units[index]}`;
}

function duration(seconds: number) {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  return days ? `${days} 天 ${hours} 小时` : `${hours} 小时`;
}

function date(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("zh-CN", {
        dateStyle: "medium",
        timeStyle: "short",
        hour12: false,
      }).format(new Date(value))
    : "暂无可用时间";
}

function StateChip({ state, availabilityReason }: { state: AdminOperationalState; availabilityReason?: AdminOperationalAvailabilityReason }) {
  const meta = state === "unavailable" && (availabilityReason === "not-configured" || availabilityReason === "unit-not-found")
    ? { ...stateMeta.unavailable, label: "未配置" }
    : stateMeta[state] ?? stateMeta.unavailable;
  const Icon = meta.Icon;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold", meta.className)}>
      <Icon className="size-3" />
      {meta.label}
    </span>
  );
}

export function AdminOperationalSnapshotView({
  snapshot,
  compact = false,
}: {
  snapshot: AdminOperationalSnapshot;
  compact?: boolean;
}) {
  const environmentLabel = {
    Production: "正式环境",
    Staging: "预发布环境",
    Local: "本机环境",
    "Local QA": "本机验收环境",
    Development: "开发环境",
    Unknown: "未知环境",
  }[snapshot.environment] ?? "未知环境";
  return (
    <div className="grid gap-5">
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-semibold">{environmentLabel}运行</h2>
            <p className="mt-1 text-xs text-muted-foreground">当前快照，不包含密钥、连接串或原始命令输出。</p>
          </div>
          <time className="text-[11px] text-muted-foreground">采集于 {date(snapshot.capturedAt)}</time>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <article className="rounded-[16px] border border-border/70 bg-card p-4">
            <p className="text-xs text-muted-foreground">环境 / Release</p>
            <p className="mt-2 font-bold">{environmentLabel}</p>
            <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground" title={snapshot.release}>{snapshot.release}</p>
          </article>
          <article className="rounded-[16px] border border-border/70 bg-card p-4">
            <p className="text-xs text-muted-foreground">Next.js 进程运行时长</p>
            <p className="mt-2 text-lg font-black">{duration(snapshot.uptimeSeconds)}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">当前应用进程</p>
          </article>
          <article className="rounded-[16px] border border-border/70 bg-card p-4">
            <p className="text-xs text-muted-foreground">当前 CPU 使用率</p>
            <p className="mt-2 text-lg font-black">{snapshot.host.cpuUsagePercent == null ? "—" : `${snapshot.host.cpuUsagePercent}%`}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">即时采样值</p>
          </article>
          <article className="rounded-[16px] border border-border/70 bg-card p-4">
            <p className="text-xs text-muted-foreground">系统负载（1 / 5 / 15 分钟）</p>
            <p className="mt-2 text-sm font-black">{snapshot.host.loadAverage.join(" / ")}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">操作系统平均负载</p>
          </article>
          <article className="rounded-[16px] border border-border/70 bg-card p-4">
            <p className="text-xs text-muted-foreground">内存（已用 / 总量）</p>
            <p className="mt-2 text-sm font-bold">{bytes(snapshot.host.memoryUsedBytes)} / {bytes(snapshot.host.memoryTotalBytes)}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Swap（已用 / 总量）{bytes(snapshot.host.swapUsedBytes)} / {bytes(snapshot.host.swapTotalBytes)}</p>
          </article>
          <article className="rounded-[16px] border border-border/70 bg-card p-4 sm:col-span-2 xl:col-span-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><HardDrive className="size-4" />服务器磁盘</div>
            <p className="mt-2 text-sm font-bold">已用 {bytes(snapshot.host.diskUsedBytes)} / 总计 {bytes(snapshot.host.diskTotalBytes)}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">剩余 {bytes(snapshot.host.diskAvailableBytes)}</p>
          </article>
          <article className="rounded-[16px] border border-border/70 bg-card p-4 sm:col-span-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><Database className="size-4" />PostgreSQL</div>
            <p className="mt-2 text-sm font-bold">数据库 {bytes(snapshot.data.databaseSizeBytes)}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">媒体源文件元数据估算 {bytes(snapshot.data.mediaSourceBytes)}</p>
          </article>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-[16px] border border-border/70 bg-card p-4">
          <div className="flex items-center gap-2"><ServerCog className="size-4 text-primary" /><h2 className="font-semibold">关键服务</h2></div>
          <div className="mt-3 divide-y divide-border/55">
            {snapshot.services.map((service) => (
              <div key={service.key} className="flex min-h-12 items-center justify-between gap-3 py-2">
                <div className="min-w-0"><p className="text-sm font-semibold">{service.label}</p><p className="truncate text-[11px] text-muted-foreground">{service.detail}</p></div>
                <StateChip state={service.state} availabilityReason={service.availabilityReason} />
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-[16px] border border-border/70 bg-card p-4">
          <div className="flex items-center gap-2"><MemoryStick className="size-4 text-primary" /><h2 className="font-semibold">定时任务</h2></div>
          <div className="mt-3 divide-y divide-border/55">
            {snapshot.timers.map((timer) => (
              <div key={timer.key} className="flex min-h-12 items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{timer.label}</p>
                  {timer.detail ? <p className="text-[11px] text-muted-foreground">{timer.detail}</p> : null}
                  {timer.state !== "unavailable" ? <p className="text-[11px] text-muted-foreground">下次 {date(timer.nextRunAt)}</p> : null}
                </div>
                <StateChip state={timer.state} availabilityReason={timer.availabilityReason} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {!compact ? (
        <section className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-[16px] border border-border/70 bg-card p-4">
            <h2 className="font-semibold">数据占用</h2>
            <div className="mt-3 divide-y divide-border/55">
              {snapshot.data.tables.map((table) => (
                <div key={table.name} className="grid min-h-11 grid-cols-[1fr_auto_auto] items-center gap-3 py-2 text-xs">
                  <span className="font-mono font-semibold">{table.name}</span>
                  <span className="text-muted-foreground">约 {table.rows} 行</span>
                  <span className="min-w-20 text-right font-semibold">{bytes(table.sizeBytes)}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground">媒体：{snapshot.data.mediaAssets} 个源记录 / {snapshot.data.mediaDerivatives} 个派生文件（按已就绪媒体与当前变体规则估算）。</p>
          </div>
          <div className="grid gap-3">
            <article className="rounded-[16px] border border-border/70 bg-card p-4">
              <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">最近异地备份</h2><StateChip state={snapshot.data.backup.state} availabilityReason={snapshot.data.backup.availabilityReason} /></div>
              <p className="mt-3 text-xs text-muted-foreground">{snapshot.data.backup.completedAt ? date(snapshot.data.backup.completedAt) : snapshot.data.backup.detail ?? "暂无可用时间"}</p>
            </article>
            <article className="rounded-[16px] border border-border/70 bg-card p-4">
              <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">隔离恢复验证</h2><StateChip state={snapshot.data.restoreVerification.state} /></div>
              <p className="mt-3 text-xs text-muted-foreground">{date(snapshot.data.restoreVerification.verifiedAt)}</p>
            </article>
          </div>
        </section>
      ) : null}
    </div>
  );
}
