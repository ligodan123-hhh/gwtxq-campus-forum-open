import { sql } from "drizzle-orm";

import { getDatabase } from "@/lib/server/db/client";
import { resolveEmailProvider, sendTransactionalEmail } from "@/lib/server/email-provider";

/**
 * 每日运营待办摘要。
 *
 * 只汇报「需要人处理」的队列长度与最久等待时长，不包含任何用户内容或标识，
 * 因此可以安全地发往站外邮箱。收件人取 OPS_DIGEST_TO，缺省回落到
 * MONITOR_ALERT_TO（本机监控告警已经在用这个地址）。
 *
 * 邮件未配置（没有收件人 / EMAIL_PROVIDER=disabled）时返回 skipped 而不是抛错，
 * 避免上线前或本地环境每天产生一条 systemd 失败记录；真正发送失败则抛错，
 * 由 runTrackedJob 记入 background_job_runs 并上报 Sentry。
 */

export type OpsDigestBucket = {
  key: string;
  count: number;
  oldestHours: number | null;
};

export type OpsDigestCounts = {
  reports: OpsDigestBucket;
  appeals: OpsDigestBucket;
  verifications: OpsDigestBucket;
  deletions: OpsDigestBucket;
  reconciliation: OpsDigestBucket;
  /** 过去 24 小时新收到的举报，用来发现刷举报或漏配告警。 */
  reportsLastDay: number;
};

export type OpsDigestMessage = {
  subject: string;
  text: string;
  html: string;
};

const BUCKET_LABELS: Record<OpsDigestBucket["key"], string> = {
  reports: "待处理举报",
  appeals: "待复核申诉",
  verifications: "待审核学生认证",
  deletions: "待处理注销申请",
  reconciliation: "待补偿内容更新",
};

const DIGEST_LINK = new URL("/admin", process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").href;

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

/**
 * 一次查询取回所有队列长度，避免摘要任务开五个连接。
 * oldest_hours 是队列里最久一条记录的等待时长（小时，保留整数）。
 */
const COUNTS_SQL = `
with queues(bucket, total, oldest_at) as (
  select 'reports', count(*), min(created_at)
    from reports where status in ('received', 'in_review')
  union all
  select 'appeals', count(*), min(submitted_at)
    from moderation_appeals where status in ('submitted', 'in_review')
  union all
  select 'verifications', count(*), min(created_at)
    from verification_requests where status = 'pending'
  union all
  select 'deletions', count(*), min(due_at)
    from account_deletion_requests where status in ('pending', 'held')
  union all
  select 'reconciliation', count(*), min(created_at)
    from content_reconciliation_jobs where next_attempt_at <= now()
)
select bucket,
       total::int as total,
       case when oldest_at is null then null
            else round(extract(epoch from (now() - oldest_at)) / 3600)::int
       end as oldest_hours
  from queues
`;

const REPORTS_LAST_DAY_SQL = `
select count(*)::int as total
  from reports
 where created_at >= now() - interval '24 hours'
`;

export async function collectOpsDigestCounts(): Promise<OpsDigestCounts> {
  const db = getDatabase();
  const [queueResult, lastDayResult] = await Promise.all([
    db.execute(sql.raw(COUNTS_SQL)),
    db.execute(sql.raw(REPORTS_LAST_DAY_SQL)),
  ]);

  const buckets: Record<string, OpsDigestBucket> = {};
  for (const row of rowsFrom<{ bucket?: unknown; total?: unknown; oldest_hours?: unknown }>(queueResult)) {
    const key = typeof row.bucket === "string" ? row.bucket : "";
    if (!key) continue;
    const oldest = row.oldest_hours === null || row.oldest_hours === undefined ? null : safeNumber(row.oldest_hours);
    buckets[key] = { key, count: safeNumber(row.total), oldestHours: oldest };
  }

  const [lastDay] = rowsFrom<{ total?: unknown }>(lastDayResult);
  return {
    reports: buckets.reports ?? { key: "reports", count: 0, oldestHours: null },
    appeals: buckets.appeals ?? { key: "appeals", count: 0, oldestHours: null },
    verifications: buckets.verifications ?? { key: "verifications", count: 0, oldestHours: null },
    deletions: buckets.deletions ?? { key: "deletions", count: 0, oldestHours: null },
    reconciliation: buckets.reconciliation ?? { key: "reconciliation", count: 0, oldestHours: null },
    reportsLastDay: safeNumber(lastDay?.total),
  };
}

function bucketLine(bucket: OpsDigestBucket) {
  const label = BUCKET_LABELS[bucket.key] ?? bucket.key;
  if (bucket.count === 0) return `${label}：0 条`;
  const waiting = bucket.oldestHours === null ? "等待时长未知" : `最久 ${bucket.oldestHours} 小时`;
  return `${label}：${bucket.count} 条（${waiting}）`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function digestDate(now: Date) {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function renderOpsDigest(counts: OpsDigestCounts, now = new Date()): OpsDigestMessage {
  const date = digestDate(now);
  const lines = [
    counts.reports,
    counts.appeals,
    counts.verifications,
    counts.deletions,
    counts.reconciliation,
  ].map(bucketLine);
  const pending = counts.reports.count
    + counts.appeals.count
    + counts.verifications.count
    + counts.deletions.count
    + counts.reconciliation.count;

  const subject = pending === 0
    ? `[校园同学圈] ${date} 运营待办：全部清空`
    : `[校园同学圈] ${date} 运营待办：${pending} 项待处理`;

  const text = [
    "校园同学圈 · 每日运营待办",
    `${date}（Asia/Shanghai）`,
    "",
    ...lines,
    "",
    `过去 24 小时新增举报：${counts.reportsLastDay} 条`,
    "",
    `后台处理入口：${DIGEST_LINK}`,
    "本邮件由系统每日 09:00 自动发送，请勿直接回复。",
  ].join("\n");

  const html = [
    "<div style=\"font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:15px;line-height:1.7;color:#1f2937\">",
    "<p><strong>校园同学圈 · 每日运营待办</strong><br />",
    `${escapeHtml(date)}（Asia/Shanghai）</p>`,
    "<ul style=\"padding-left:20px\">",
    ...lines.map((line) => `<li>${escapeHtml(line)}</li>`),
    "</ul>",
    `<p>过去 24 小时新增举报：${counts.reportsLastDay} 条</p>`,
    `<p><a href="${DIGEST_LINK}">进入后台处理</a></p>`,
    "<p style=\"color:#6b7280;font-size:13px\">本邮件由系统每日 09:00 自动发送，请勿直接回复。</p>",
    "</div>",
  ].join("");

  return { subject, text, html };
}

const NEWLINE = /[\r\n]/;

export type OpsDigestResult = {
  status: "sent" | "skipped";
  reason: string | null;
  provider: string | null;
  messageId: string | null;
  pending: number;
  reports: number;
  appeals: number;
  verifications: number;
  deletions: number;
  reconciliation: number;
  reportsLastDay: number;
};

export async function runOpsDigest(
  env: Record<string, string | undefined> = process.env,
  now = new Date(),
): Promise<OpsDigestResult> {
  const counts = await collectOpsDigestCounts();
  const digest = renderOpsDigest(counts, now);
  const pending = counts.reports.count
    + counts.appeals.count
    + counts.verifications.count
    + counts.deletions.count
    + counts.reconciliation.count;
  const metrics = {
    pending,
    reports: counts.reports.count,
    appeals: counts.appeals.count,
    verifications: counts.verifications.count,
    deletions: counts.deletions.count,
    reconciliation: counts.reconciliation.count,
    reportsLastDay: counts.reportsLastDay,
  };

  const recipient = (env.OPS_DIGEST_TO?.trim() || env.MONITOR_ALERT_TO?.trim() || "");
  if (!recipient || NEWLINE.test(recipient) || !recipient.includes("@")) {
    return { status: "skipped", reason: "recipient_unconfigured", provider: null, messageId: null, ...metrics };
  }
  const provider = resolveEmailProvider(env);
  if (provider === "disabled") {
    return { status: "skipped", reason: "email_provider_disabled", provider, messageId: null, ...metrics };
  }

  const result = await sendTransactionalEmail(
    {
      to: recipient,
      subject: digest.subject,
      text: digest.text,
      html: digest.html,
      // 同一天重复触发只会发一封（provider 侧幂等）。
      idempotencyKey: `ops-digest-${digestDate(now)}`,
      metadata: { purpose: "security" },
    },
    { env },
  );

  return {
    status: "sent",
    reason: null,
    provider: result.provider,
    messageId: result.messageId,
    ...metrics,
  };
}