export type RuntimeConfigurationIssue = {
  code: string;
  summary: string;
};

export type RegistrationMode = "open" | "closed";

type RuntimeEnvironment = Record<string, string | undefined>;

const UNSAFE_PRODUCTION_FLAGS = [
  "ENABLE_TEST_CODES",
  "ALLOW_DATABASE_SEED",
  "ENABLE_LOCAL_QA",
  "NEXT_PUBLIC_ENABLE_LOCAL_QA",
  "ALLOW_MOCK_PAYMENT",
] as const;

function enabled(value: string | undefined) {
  return value?.trim().toLowerCase() === "true";
}

function placeholder(value: string | undefined) {
  return !value || /replace[-_ ]?with|change[-_ ]?me|user:password@host/i.test(value);
}

function secretIsStrongEnough(value: string | undefined) {
  return !placeholder(value) && (value?.trim().length ?? 0) >= 32;
}

function privateProfileKeyIsValid(value: string | undefined) {
  const key = value?.trim() ?? "";
  return /^[a-f\d]{64}$/i.test(key) || /^[A-Za-z0-9+/]{43}=?$/.test(key);
}

function parseHttpsOrigin(value: string | undefined) {
  if (!value || placeholder(value)) return null;
  try {
    const parsed = new URL(value);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash ||
      (parsed.pathname !== "/" && parsed.pathname !== "")
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function databaseUrlIsValid(value: string | undefined) {
  if (!value || placeholder(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "postgresql:" || parsed.protocol === "postgres:";
  } catch {
    return false;
  }
}

export function isProductionRuntime(
  env: RuntimeEnvironment = process.env,
) {
  return env.APP_ENV === "production";
}

export function isClosedBetaMode(
  env: RuntimeEnvironment = process.env,
) {
  if (env.CLOSED_BETA_MODE !== undefined) return enabled(env.CLOSED_BETA_MODE);
  return isProductionRuntime(env);
}

export function isPublicIndexingEnabled(
  env: RuntimeEnvironment = process.env,
) {
  return enabled(env.PUBLIC_INDEXING_ENABLED) && !isClosedBetaMode(env);
}

export function getRegistrationMode(
  env: RuntimeEnvironment = process.env,
): RegistrationMode {
  if (env.REGISTRATION_MODE === "open") return "open";
  if (env.REGISTRATION_MODE === "closed") return "closed";
  return isProductionRuntime(env) ? "closed" : "open";
}

export function isRegistrationOpen(
  env: RuntimeEnvironment = process.env,
) {
  return getRegistrationMode(env) === "open";
}

export function getSiteOrigin(env: RuntimeEnvironment = process.env) {
  try {
    return new URL(env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function getProductionRuntimeConfigurationIssues(
  env: RuntimeEnvironment = process.env,
): RuntimeConfigurationIssue[] {
  if (!isProductionRuntime(env)) return [];

  const issues: RuntimeConfigurationIssue[] = [];
  const add = (code: string, summary: string) => issues.push({ code, summary });

  if (env.APP_DATA_MODE !== "database") {
    add("database_mode_required", "生产环境必须使用数据库数据模式");
  }
  if (!databaseUrlIsValid(env.DATABASE_URL)) {
    add("database_url_invalid", "生产数据库连接尚未正确配置");
  }

  const publicOrigin = parseHttpsOrigin(env.NEXT_PUBLIC_APP_URL);
  if (!publicOrigin) {
    add("public_url_invalid", "公开站点地址必须是完整的 HTTPS Origin");
  }
  const acceptedOrigins = (env.APP_ORIGIN ?? "")
    .split(",")
    .map((entry) => parseHttpsOrigin(entry.trim()))
    .filter((entry): entry is string => Boolean(entry));
  if (!acceptedOrigins.length) {
    add("app_origin_invalid", "请求来源白名单必须至少包含一个 HTTPS Origin");
  } else if (publicOrigin && !acceptedOrigins.includes(publicOrigin)) {
    add("public_origin_not_allowed", "公开站点地址必须包含在请求来源白名单中");
  }

  if (!privateProfileKeyIsValid(env.PROFILE_PRIVATE_DATA_KEY_V1)) {
    add("private_profile_key_invalid", "私密资料加密密钥必须是 32 字节密钥");
  }
  if (placeholder(env.APP_RELEASE) || (env.APP_RELEASE?.trim().length ?? 0) < 7) {
    add("release_id_invalid", "生产版本必须包含可回滚的 Release ID");
  }
  if (!privateProfileKeyIsValid(env.STAFF_TOTP_ENCRYPTION_KEY)) {
    add("staff_totp_key_invalid", "后台 TOTP 加密密钥必须是独立的 32 字节密钥");
  }
  if (!secretIsStrongEnough(env.STAFF_CAPTCHA_SECRET || env.AUTH_SECRET)) {
    add("staff_secret_invalid", "后台验证码密钥至少需要 32 个字符");
  }
  if (!secretIsStrongEnough(env.CRON_SECRET)) {
    add("cron_secret_invalid", "内部定时任务密钥至少需要 32 个字符");
  }
  if (!secretIsStrongEnough(env.MIGRATION_SECRET)) {
    add("migration_secret_invalid", "迁移与受保护工具密钥至少需要 32 个字符");
  }
  if (
    env.PUBLISHING_CRON_SECRET &&
    !secretIsStrongEnough(env.PUBLISHING_CRON_SECRET)
  ) {
    add("publishing_cron_secret_invalid", "发布调度密钥至少需要 32 个字符");
  }
  if (!secretIsStrongEnough(env.ACCOUNT_LIFECYCLE_CRON_SECRET ?? env.CRON_SECRET)) {
    add("account_lifecycle_cron_secret_invalid", "账号生命周期任务密钥至少需要 32 个字符");
  }
  const storageValues = [env.R2_ACCOUNT_ID, env.R2_ACCESS_KEY_ID, env.R2_SECRET_ACCESS_KEY, env.R2_BUCKET];
  if (storageValues.some((value) => placeholder(value))) {
    add("storage_not_configured", "生产对象存储尚未完整配置");
  }
  try {
    if (!env.R2_ENDPOINT || new URL(env.R2_ENDPOINT).protocol !== "https:") {
      add("storage_endpoint_invalid", "R2 S3 Endpoint 必须使用 HTTPS");
    }
  } catch {
    add("storage_endpoint_invalid", "R2 S3 Endpoint 必须使用 HTTPS");
  }
  try {
    if (!env.R2_PUBLIC_BASE_URL || new URL(env.R2_PUBLIC_BASE_URL).protocol !== "https:") {
      add("storage_public_url_invalid", "生产媒体公开地址必须使用 HTTPS");
    }
  } catch {
    add("storage_public_url_invalid", "生产媒体公开地址必须使用 HTTPS");
  }
  if (env.UPLOAD_SCANNER_MODE !== "required") {
    add("upload_scanner_required", "生产上传必须使用 fail-closed 扫描策略");
  } else if (placeholder(env.MALWARE_SCANNER_URL) || !secretIsStrongEnough(env.MALWARE_SCANNER_TOKEN)) {
    add("upload_scanner_not_configured", "生产上传安全扫描 Provider 尚未配置");
  }
  try {
    if (!env.SENTRY_DSN || new URL(env.SENTRY_DSN).protocol !== "https:") {
      add("sentry_dsn_invalid", "生产错误监控 DSN 尚未正确配置");
    }
  } catch {
    add("sentry_dsn_invalid", "生产错误监控 DSN 尚未正确配置");
  }

  for (const flag of UNSAFE_PRODUCTION_FLAGS) {
    if (enabled(env[flag])) {
      add(
        `unsafe_flag_${flag.toLowerCase()}`,
        `生产环境不得开启 ${flag}`,
      );
    }
  }
  if (env.PAYMENT_MODE === "mock") {
    add("mock_payment_mode", "生产环境不得使用模拟支付模式");
  }
  if (isClosedBetaMode(env) && enabled(env.PUBLIC_INDEXING_ENABLED)) {
    add("closed_beta_indexing", "封闭测试期间不得允许搜索引擎收录");
  }

  if (
    env.REGISTRATION_MODE !== undefined &&
    env.REGISTRATION_MODE !== "open" &&
    env.REGISTRATION_MODE !== "closed"
  ) {
    add("registration_mode_invalid", "注册模式必须是 open 或 closed");
  }
  if (getRegistrationMode(env) === "open") {
    const provider =
      env.EMAIL_PROVIDER?.trim().toLowerCase() ||
      (env.EMAIL_DELIVERY_WEBHOOK_URL || env.EMAIL_DELIVERY_SECRET
        ? "webhook"
        : "disabled");
    if (provider === "resend") {
      if (
        placeholder(env.RESEND_API_KEY) ||
        !env.RESEND_API_KEY?.trim().startsWith("re_")
      ) {
        add("resend_api_key_invalid", "开放注册前必须配置 Resend API Key");
      }
      if (
        placeholder(env.EMAIL_FROM) ||
        !/[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(
          env.EMAIL_FROM?.trim() ?? "",
        )
      ) {
        add("email_from_invalid", "开放注册前必须配置已验证域名的发件地址");
      }
    } else if (provider === "tencent_ses") {
      if (
        placeholder(env.TENCENT_SES_SECRET_ID) ||
        !env.TENCENT_SES_SECRET_ID?.trim().startsWith("AKID")
      ) {
        add("tencent_ses_secret_id_invalid", "开放注册前必须配置腾讯云邮件 SecretId");
      }
      if (placeholder(env.TENCENT_SES_SECRET_KEY)) {
        add("tencent_ses_secret_key_invalid", "开放注册前必须配置腾讯云邮件 SecretKey");
      }
      const tencentFrom = env.TENCENT_SES_FROM?.trim() || env.EMAIL_FROM?.trim();
      if (
        placeholder(tencentFrom) ||
        !/[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(tencentFrom ?? "")
      ) {
        add("email_from_invalid", "开放注册前必须配置已验证域名的发信地址");
      }
      if (placeholder(env.TENCENT_SES_REGION)) {
        add("tencent_ses_region_invalid", "开放注册前必须配置腾讯云邮件 Region");
      }
      const tpl = Number(env.TENCENT_SES_TEMPLATE_ID);
      if (!Number.isInteger(tpl) || tpl <= 0) {
        add("tencent_ses_template_id_invalid", "开放注册前必须配置腾讯云邮件模板 ID");
      }
    } else if (provider === "webhook") {
      let validWebhook = false;
      try {
        validWebhook =
          new URL(env.EMAIL_DELIVERY_WEBHOOK_URL ?? "").protocol === "https:";
      } catch {
        validWebhook = false;
      }
      if (!validWebhook) {
        add("email_webhook_url_invalid", "生产邮件 Webhook 必须使用 HTTPS");
      }
      if (!secretIsStrongEnough(env.EMAIL_DELIVERY_SECRET)) {
        add("email_webhook_secret_invalid", "邮件 Webhook 密钥至少需要 32 个字符");
      }
    } else {
      add(
        "email_provider_required",
        "开放注册前必须启用 resend 或 webhook 邮件 Provider",
      );
    }
  }

  return issues;
}
