import { execFile } from "node:child_process";
import { cpus, freemem, loadavg, platform, totalmem } from "node:os";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

import { sql } from "drizzle-orm";

import { publicMediaVariantSpecs } from "@/lib/media-variants";
import type {
  AdminOperationalAvailabilityReason,
  AdminOperationalSnapshot,
  AdminOperationalState,
} from "@/lib/system-health";
import { getDatabase } from "@/lib/server/db/client";
import { mediaAssets } from "@/lib/server/db/schema";

const execFileAsync = promisify(execFile);
const SNAPSHOT_TTL_MS = 30_000;
let cached: { expiresAt: number; value: AdminOperationalSnapshot } | null = null;

const SERVICES = [
  ["next", "Next.js", "gwtxq.service"],
  ["nginx", "Nginx", "nginx.service"],
  ["postgresql", "PostgreSQL", "postgresql.service"],
  ["clamav", "ClamAV", "clamav-daemon.service"],
  ["media_scanner", "媒体处理 / 扫描", "gwtxq-scanner.service"],
] as const;

const TIMERS = [
  ["publishing", "定时发布", "gwtxq-publishing.timer"],
  ["account_lifecycle", "账号生命周期", "gwtxq-account-lifecycle.timer"],
  ["verification_cleanup", "认证材料清理", "gwtxq-verification-cleanup.timer"],
  ["badge_reconcile", "徽章校准", "gwtxq-badge-reconcile.timer"],
  ["content_reconcile", "内容更新补偿", "gwtxq-content-reconcile.timer"],
  ["ops_digest", "运营待办摘要", "gwtxq-ops-digest.timer"],
  ["backup", "PostgreSQL 备份", "gwtxq-backup.timer"],
  ["monitor", "运维监控与告警", "gwtxq-monitor.timer"],
  ["moderation-scan", "待审队列扫描", "gwtxq-moderation-scan.timer"],
] as const;

const STAGING_SERVICE_UNITS: Record<string, string> = {
  next: "gwtxq-staging.service",
  nginx: "nginx.service",
  postgresql: "postgresql.service",
  clamav: "clamav-daemon.service",
  media_scanner: "gwtxq-staging-scanner.service",
};

type UnitSpec = readonly [key: string, label: string, unit: string | null];

function runtimeProfile() {
  const appEnv = process.env.APP_ENV;
  const environment: AdminOperationalSnapshot["environment"] =
    appEnv === "production" ? "Production"
      : appEnv === "staging" ? "Staging"
        : appEnv === "local-test" ? "Local QA"
          : appEnv === "local" ? "Local"
            : !appEnv || appEnv === "development" || appEnv === "test" ? "Development"
              : "Unknown";
  const services: UnitSpec[] = SERVICES.map(([key, label, unit]) => [
    key,
    label,
    appEnv === "production" ? unit : appEnv === "staging" ? STAGING_SERVICE_UNITS[key] ?? null : null,
  ]);
  if (appEnv === "staging") services.push(["tunnel", "外部入口 / Tunnel", "gwtxq-staging-tunnel.service"]);
  return {
    environment,
    services,
    // Staging/local schedulers are not installed by the current deployment.
    // Do not substitute similarly named Production units or imply jobs ran.
    timers: TIMERS.map(([key, label, unit]): UnitSpec => [key, label, appEnv === "production" ? unit : null]),
    backupUnit: appEnv === "production" ? "gwtxq-backup.service" : null,
  };
}

function rowsFrom<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows?: unknown[] }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

function safeNumber(value: unknown) {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

async function command(file: string, args: string[]) {
  try {
    const result = await execFileAsync(file, args, {
      timeout: 2_500,
      windowsHide: true,
      maxBuffer: 64 * 1024,
    });
    return result.stdout.trim();
  } catch {
    return null;
  }
}

function parseProperties(value: string | null) {
  const output = new Map<string, string>();
  for (const line of value?.split(/\r?\n/) ?? []) {
    const index = line.indexOf("=");
    if (index > 0) output.set(line.slice(0, index), line.slice(index + 1));
  }
  return output;
}

function timestamp(value: string | undefined) {
  if (!value || value === "n/a") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function systemdUnit(name: string | null) {
  if (!name || platform() !== "linux") return null;
  const value = await command("systemctl", [
    "show",
    name,
    "--property=LoadState,ActiveState,SubState,Result,ExecMainStatus,ExecMainExitTimestamp,LastTriggerUSec,NextElapseUSecRealtime",
  ]);
  return value === null ? null : parseProperties(value);
}

function unitAvailabilityReason(properties: Map<string, string> | null, configured: boolean): AdminOperationalAvailabilityReason | undefined {
  if (!configured) return "not-configured";
  if (!properties?.get("LoadState")) return "read-unavailable";
  if (properties.get("LoadState") === "not-found") return "unit-not-found";
  return undefined;
}

function unitState(properties: Map<string, string> | null, configured: boolean): AdminOperationalState {
  if (unitAvailabilityReason(properties, configured)) return "unavailable";
  if (!properties) return "unavailable";
  if (properties.get("ActiveState") === "active") return "healthy";
  if (properties.get("Result") === "failed" || properties.get("ActiveState") === "failed") return "failed";
  return "attention";
}

function unitDetail(properties: Map<string, string> | null, configured: boolean) {
  if (!configured) return "当前环境未配置";
  if (!properties?.get("LoadState")) return "当前运行环境无法读取 systemd";
  if (properties.get("LoadState") === "not-found") return "服务单元未安装";
  return [properties.get("ActiveState"), properties.get("SubState")].filter(Boolean).join(" / ") || "未获取到运行状态";
}

function backupSnapshot(properties: Map<string, string> | null, configured: boolean): AdminOperationalSnapshot["data"]["backup"] {
  const state = unitState(properties, configured);
  const detail = unitDetail(properties, configured);
  if (state === "unavailable") return { state, completedAt: null, detail, availabilityReason: unitAvailabilityReason(properties, configured) };
  if (state === "failed" || (properties?.get("Result") && properties.get("Result") !== "success")) {
    return { state: "failed", completedAt: null, detail };
  }
  const completedAt = timestamp(properties?.get("ExecMainExitTimestamp"));
  if (properties?.get("Result") === "success" && completedAt) return { state: "healthy", completedAt, detail };
  return { state: "attention", completedAt: null, detail: "尚无成功完成记录" };
}

async function cpuUsagePercent() {
  const sample = () =>
    cpus().reduce(
      (summary, cpu) => {
        const total = Object.values(cpu.times).reduce((sum, value) => sum + value, 0);
        return { idle: summary.idle + cpu.times.idle, total: summary.total + total };
      },
      { idle: 0, total: 0 },
    );
  const before = sample();
  await new Promise((resolve) => setTimeout(resolve, 120));
  const after = sample();
  const total = after.total - before.total;
  if (total <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((1 - (after.idle - before.idle) / total) * 1_000) / 10));
}

async function swapSnapshot() {
  if (platform() !== "linux") return { used: null, total: null };
  try {
    const value = await readFile("/proc/meminfo", "utf8");
    const total = safeNumber(value.match(/^SwapTotal:\s+(\d+)/m)?.[1]) * 1024;
    const free = safeNumber(value.match(/^SwapFree:\s+(\d+)/m)?.[1]) * 1024;
    return { used: Math.max(0, total - free), total };
  } catch {
    return { used: null, total: null };
  }
}

async function diskSnapshot() {
  if (platform() !== "linux") return { used: null, total: null, available: null };
  const value = await command("df", ["-kP", "/"]);
  const fields = value?.split(/\r?\n/).at(-1)?.trim().split(/\s+/);
  if (!fields || fields.length < 6) return { used: null, total: null, available: null };
  return {
    total: safeNumber(fields[1]) * 1024,
    used: safeNumber(fields[2]) * 1024,
    available: safeNumber(fields[3]) * 1024,
  };
}

async function databaseSnapshot() {
  const db = getDatabase();
  const [sizeResult, tableResult, mediaResult] = await Promise.all([
    db.execute(sql`select pg_database_size(current_database())::text as "sizeBytes"`),
    db.execute(sql`
      select relname as name,
        coalesce(n_live_tup, 0)::text as rows,
        pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(relname))::text as "sizeBytes"
      from pg_stat_user_tables
      where relname in ('users','posts','comments','messages','notifications','media_assets','moderation_cases')
      order by pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(relname)) desc
      limit 6
    `),
    db
      .select({
        purpose: mediaAssets.purpose,
        status: mediaAssets.status,
        byteSize: mediaAssets.byteSize,
      })
      .from(mediaAssets),
  ]);
  const databaseSize = rowsFrom<{ sizeBytes: string }>(sizeResult)[0];
  const tables = rowsFrom<{ name: string; rows: string; sizeBytes: string }>(tableResult);
  const readyMedia = mediaResult.filter((item) => item.status === "ready");
  return {
    databaseSizeBytes: databaseSize ? safeNumber(databaseSize.sizeBytes) : null,
    tables: tables.map((item) => ({
      name: item.name,
      rows: safeNumber(item.rows),
      sizeBytes: safeNumber(item.sizeBytes),
    })),
    mediaAssets: mediaResult.length,
    mediaDerivatives: readyMedia.reduce(
      (total, item) => total + publicMediaVariantSpecs(item.purpose).length,
      0,
    ),
    mediaSourceBytes: mediaResult.reduce((total, item) => total + item.byteSize, 0),
  };
}

export async function getAdminOperationalSnapshot(options?: { refresh?: boolean }) {
  if (!options?.refresh && cached && cached.expiresAt > Date.now()) return cached.value;
  const profile = runtimeProfile();
  const [cpu, swap, disk, serviceUnits, timerUnits, database, backupUnit] = await Promise.all([
    cpuUsagePercent(),
    swapSnapshot(),
    diskSnapshot(),
    Promise.all(profile.services.map(([, , unit]) => systemdUnit(unit))),
    Promise.all(profile.timers.map(([, , unit]) => systemdUnit(unit))),
    databaseSnapshot(),
    systemdUnit(profile.backupUnit),
  ]);
  const snapshot: AdminOperationalSnapshot = {
    capturedAt: new Date().toISOString(),
    environment: profile.environment,
    release: process.env.APP_RELEASE?.trim() || "local-development",
    uptimeSeconds: Math.round(process.uptime()),
    host: {
      cpuUsagePercent: cpu,
      loadAverage: loadavg().map((value) => Math.round(value * 100) / 100),
      memoryUsedBytes: totalmem() - freemem(),
      memoryTotalBytes: totalmem(),
      swapUsedBytes: swap.used,
      swapTotalBytes: swap.total,
      diskUsedBytes: disk.used,
      diskTotalBytes: disk.total,
      diskAvailableBytes: disk.available,
    },
    services: profile.services.map(([key, label, unit], index) => {
      const properties = serviceUnits[index];
      return {
        key,
        label,
        state: unitState(properties, unit !== null),
        availabilityReason: unitAvailabilityReason(properties, unit !== null),
        detail: unitDetail(properties, unit !== null),
      };
    }),
    timers: profile.timers.map(([key, label, unit], index) => {
      const properties = timerUnits[index];
      return {
        key,
        label,
        state: unitState(properties, unit !== null),
        availabilityReason: unitAvailabilityReason(properties, unit !== null),
        detail: unitDetail(properties, unit !== null),
        nextRunAt: timestamp(properties?.get("NextElapseUSecRealtime")),
        lastRunAt: timestamp(properties?.get("LastTriggerUSec")),
      };
    }),
    data: {
      ...database,
      backup: backupSnapshot(backupUnit, profile.backupUnit !== null),
      restoreVerification: {
        state: process.env.OFFSITE_BACKUP_RESTORE_VERIFIED === "true" ? "healthy" : "attention",
        verifiedAt: timestamp(process.env.OFFSITE_BACKUP_RESTORE_VERIFIED_AT),
      },
    },
  };
  cached = { expiresAt: Date.now() + SNAPSHOT_TTL_MS, value: snapshot };
  return snapshot;
}
