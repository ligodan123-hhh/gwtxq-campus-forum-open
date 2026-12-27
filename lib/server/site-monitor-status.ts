import { readFile } from "node:fs/promises";

/**
 * Site health snapshot written by the operations monitor on the production host.
 *
 * Alert email is switched off (owner decision 2026-12-02): operators read the
 * same checks in the admin panel instead. The monitor keeps the incident
 * bookkeeping and only persists this file, so the panel can show what would have
 * been mailed. A missing or unreadable file is reported as unavailable rather
 * than as healthy.
 */
export type SiteMonitorCheck = { key: string; ok: boolean; urgent: boolean };

export type SiteMonitorStatus = {
  generatedAt: string;
  release: string;
  alertMode: "in_app" | "email";
  checks: SiteMonitorCheck[];
  incident: { id: string; openedAt: string; lastKeys: string[] } | null;
  counters: Record<string, number>;
  deliveries: Array<{ event: string; acceptedAt: string; status: string }>;
};

export type SiteMonitorState =
  | { available: true; status: SiteMonitorStatus }
  | { available: false; reason: "not-configured" | "read-unavailable" | "invalid" };

export const SITE_MONITOR_LABELS: Record<string, string> = {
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

function statusPath() {
  const configured = process.env.MONITOR_STATUS_PATH?.trim();
  return configured || "/var/lib/campus-community/status.json";
}

function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function parse(raw: string): SiteMonitorStatus | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.checks) || record.checks.length === 0) return null;
  const checks: SiteMonitorCheck[] = [];
  for (const entry of record.checks) {
    if (!entry || typeof entry !== "object") return null;
    const check = entry as Record<string, unknown>;
    if (typeof check.key !== "string" || typeof check.ok !== "boolean") return null;
    checks.push({ key: check.key, ok: check.ok, urgent: check.urgent === true });
  }
  const generatedAt = number(record.generatedAt);
  if (generatedAt <= 0) return null;
  const incidentRaw = record.incident;
  const incident =
    incidentRaw && typeof incidentRaw === "object"
      ? (() => {
          const item = incidentRaw as Record<string, unknown>;
          return {
            id: typeof item.id === "string" ? item.id : "",
            openedAt: new Date(number(item.openedAt)).toISOString(),
            lastKeys: Array.isArray(item.lastKeys) ? item.lastKeys.filter((key): key is string => typeof key === "string") : [],
          };
        })()
      : null;
  const counters: Record<string, number> = {};
  if (record.counters && typeof record.counters === "object") {
    for (const [key, value2] of Object.entries(record.counters as Record<string, unknown>)) {
      if (typeof value2 === "number" && Number.isFinite(value2)) counters[key] = value2;
    }
  }
  const deliveries = Array.isArray(record.deliveries)
    ? record.deliveries.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const item = entry as Record<string, unknown>;
        if (typeof item.event !== "string") return [];
        return [
          {
            event: item.event,
            acceptedAt: new Date(number(item.acceptedAt)).toISOString(),
            status: typeof item.status === "string" ? item.status : "unknown",
          },
        ];
      })
    : [];
  return {
    generatedAt: new Date(generatedAt).toISOString(),
    release: typeof record.release === "string" ? record.release : "",
    alertMode: record.alertMode === "email" ? "email" : "in_app",
    checks,
    incident,
    counters,
    deliveries,
  };
}

export async function getSiteMonitorStatus(): Promise<SiteMonitorState> {
  const path = statusPath();
  let raw: string;
  try {
    raw = await readFile(/*turbopackIgnore: true*/ path, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return { available: false, reason: code === "ENOENT" || code === "EACCES" ? "not-configured" : "read-unavailable" };
  }
  const status = parse(raw);
  if (!status) return { available: false, reason: "invalid" };
  return { available: true, status };
}