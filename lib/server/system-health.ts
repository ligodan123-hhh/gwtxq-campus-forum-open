import { and, count, eq, inArray, isNotNull, sql } from "drizzle-orm";

import type {
  SystemHealthItem,
  SystemHealthStatus,
  SystemHealthViewModel,
} from "@/lib/system-health";
import {
  getProductionRuntimeConfigurationIssues,
  isProductionRuntime,
} from "@/lib/runtime-config";
import { getDatabase } from "@/lib/server/db/client";
import { platformFeatureFlags, staffAccounts, staffMfaCredentials } from "@/lib/server/db/schema";
import {
  getEmailProviderConfigurationIssues,
  resolveEmailProvider,
} from "@/lib/server/email-provider";
import { resendWebhookConfigured } from "@/lib/server/email-observability";
import { getPromotionLaunchReadiness } from "@/lib/server/promotion-readiness";
import {
  malwareScannerConfigured,
  probeMalwareScanner,
  probeR2,
  r2Configured,
} from "@/lib/server/r2";

function item(
  key: string,
  label: string,
  status: SystemHealthStatus,
  summary: string,
): SystemHealthItem {
  return { key, label, status, summary, checkedAt: new Date().toISOString() };
}

async function probeDatabase() {
  try {
    await getDatabase().execute(sql`select 1 as ok`);
    return item("database", "数据库", "healthy", "连接与只读查询正常");
  } catch {
    return item("database", "数据库", "degraded", "连接或查询失败");
  }
}

async function probeObjectStorage() {
  if (!r2Configured()) {
    return item("object_storage", "对象存储", "unconfigured", "尚未配置正式媒体存储");
  }
  try {
    return (await probeR2())
      ? item("object_storage", "对象存储", "healthy", "存储桶探测正常")
      : item("object_storage", "对象存储", "degraded", "存储桶探测失败");
  } catch {
    return item("object_storage", "对象存储", "degraded", "存储桶探测失败");
  }
}

async function probeErrorMonitoring() {
  return process.env.SENTRY_DSN
    ? item("error_monitoring", "错误监控", "healthy", "Sentry 服务端错误采集已配置")
    : item("error_monitoring", "错误监控", "unconfigured", "尚未接入错误监控 Provider");
}

async function probeUploadScanner() {
  if (!malwareScannerConfigured()) {
    return item("upload_scanner", "上传安全扫描", "unconfigured", "隔离扫描器尚未配置");
  }
  return (await probeMalwareScanner())
    ? item("upload_scanner", "上传安全扫描", "healthy", "隔离区与 ClamAV fail-closed 扫描正常")
    : item("upload_scanner", "上传安全扫描", "degraded", "扫描器不可用；新上传将保持待处理");
}

export async function getSystemHealth(): Promise<SystemHealthViewModel> {
  const runtimeConfigurationIssues =
    getProductionRuntimeConfigurationIssues();
  const emailProvider = resolveEmailProvider();
  const emailConfigurationIssues = getEmailProviderConfigurationIssues();
  const emailEventTrackingReady =
    emailProvider !== "resend" || resendWebhookConfigured();
  const [database, objectStorage, uploadScanner, monitoring, featureRows, promotionReadiness, [activeStaff], [mfaStaff]] = await Promise.all([
    probeDatabase(),
    probeObjectStorage(),
    probeUploadScanner(),
    probeErrorMonitoring(),
    getDatabase()
      .select({ key: platformFeatureFlags.key, enabled: platformFeatureFlags.enabled })
      .from(platformFeatureFlags)
      .where(inArray(platformFeatureFlags.key, ["ads", "realPayment"]))
      .catch(() => []),
    getPromotionLaunchReadiness().catch(() => null),
    getDatabase().select({ total: count() }).from(staffAccounts).where(eq(staffAccounts.status, "active")).catch(() => [{ total: 0 }]),
    getDatabase().select({ total: count() }).from(staffMfaCredentials).innerJoin(staffAccounts, eq(staffAccounts.id, staffMfaCredentials.staffAccountId)).where(and(eq(staffAccounts.status, "active"), isNotNull(staffMfaCredentials.enrolledAt))).catch(() => [{ total: 0 }]),
  ]);
  const featureMap = new Map(featureRows.map((row) => [row.key, row.enabled]));
  const ads = featureMap.get("ads") ?? false;
  const payment = featureMap.get("realPayment") ?? false;
  const items: SystemHealthItem[] = [
    item(
      "runtime_configuration",
      "生产运行配置",
      runtimeConfigurationIssues.length ? "degraded" : "healthy",
      isProductionRuntime()
        ? runtimeConfigurationIssues.length
          ? `有 ${runtimeConfigurationIssues.length} 项上线阻塞配置待处理`
          : "生产环境核心安全配置已通过"
        : "当前为非生产环境，生产强校验未启用",
    ),
    database,
    objectStorage,
    uploadScanner,
    item(
      "staff_mfa",
      "后台双重验证",
      Number(activeStaff.total) > 0 && Number(activeStaff.total) === Number(mfaStaff.total) ? "healthy" : "degraded",
      `${Number(mfaStaff.total)}/${Number(activeStaff.total)} 个有效后台账号已完成 MFA`,
    ),
    item(
      "email",
      "邮件服务",
      emailConfigurationIssues.length > 0
        ? "unconfigured"
        : emailEventTrackingReady
          ? "healthy"
          : "degraded",
      emailConfigurationIssues.length === 0
        ? emailEventTrackingReady
          ? `${emailProvider === "resend" ? "Resend" : "Webhook"} 发送与投递回执已配置`
          : "邮件发送可用，但投递回执签名尚未配置"
        : "尚未配置正式邮件 Provider",
    ),
    item(
      "jobs",
      "任务队列与定时器",
      process.env.CRON_SECRET &&
        process.env.SCHEDULED_PUBLISHING_SCHEDULER_READY === "true" &&
        process.env.ACCOUNT_LIFECYCLE_CRON_READY === "true"
        ? "healthy"
        : "unconfigured",
      process.env.CRON_SECRET &&
        process.env.SCHEDULED_PUBLISHING_SCHEDULER_READY === "true" &&
        process.env.ACCOUNT_LIFECYCLE_CRON_READY === "true"
        ? "发布调度、注销清理和导出过期任务均已确认"
        : process.env.CRON_SECRET
          ? "内部任务鉴权已配置，发布调度仍待部署验收"
          : "尚未配置任务调度鉴权",
    ),
    item(
      "payment",
      "支付与回调",
      payment && process.env.PAYMENT_PROVIDER_READY === "true" ? "healthy" : "unconfigured",
      payment && process.env.PAYMENT_PROVIDER_READY === "true" ? "支付开关与 Provider 已就绪" : "真实支付保持关闭",
    ),
    item(
      "advertising",
      "推广投放",
      ads && !promotionReadiness?.ready ? "degraded" : ads ? "healthy" : "unconfigured",
      ads && !promotionReadiness?.ready
        ? "展示开关已开启，但上线门禁未完整通过"
        : ads
          ? "仅展示审核通过的帖子推广，并受频控与额度约束"
          : "推广展示总开关关闭",
    ),
    item(
      "promotion_launch_gate",
      "推广上线门禁",
      !promotionReadiness
        ? "degraded"
        : promotionReadiness.ready
          ? "healthy"
          : "unconfigured",
      promotionReadiness
        ? promotionReadiness.ready
          ? `全部门禁通过；最低七日中位 DAU 为 ${promotionReadiness.minimumRollingMedianDau}`
          : `最低七日中位 DAU 为 ${promotionReadiness.minimumRollingMedianDau}；待完成：${promotionReadiness.checks.filter((check) => !check.ready).map((check) => check.label).join("、")}`
        : "无法读取推广上线门禁",
    ),
    monitoring,
    item(
      "external_emergency",
      "站外应急覆盖",
      process.env.EMERGENCY_CONTROL_URL || process.env.PLATFORM_EMERGENCY_MODE
        ? "healthy"
        : "unconfigured",
      process.env.EMERGENCY_CONTROL_URL
        ? "Edge Config / KV HTTP 适配器已配置"
        : process.env.PLATFORM_EMERGENCY_MODE
          ? "环境变量后备开关已配置"
          : "尚未配置数据库外应急控制",
    ),
  ];
  const overall: SystemHealthStatus = items.some((entry) => entry.status === "degraded")
    ? "degraded"
    : items.some((entry) => entry.status === "unconfigured")
      ? "unconfigured"
      : "healthy";
  return {
    overall,
    items,
    note: "仅显示能力状态，不返回连接串、密钥、桶名或用户数据。",
  };
}
