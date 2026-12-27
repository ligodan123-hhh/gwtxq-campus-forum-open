import { bareAddress, sendViaTencentSes } from "./tencent-ses.ts";

export type EmailProviderName =
  | "disabled"
  | "resend"
  | "tencent_ses"
  | "webhook";

export type EmailProviderConfigurationIssue = {
  code: string;
  summary: string;
};

export type TransactionalEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  idempotencyKey: string;
  metadata: {
    purpose: "account" | "campus_identity" | "password_reset" | "security" | "deletion" | "mfa";
    code?: string;
    deliveryId?: string;
  };
};

export type EmailProviderResult = {
  provider: Exclude<EmailProviderName, "disabled">;
  messageId: string | null;
  /** Set when the primary provider failed synchronously and a fallback sent. */
  fallbackReason?: string | null;
};

type RuntimeEnvironment = Record<string, string | undefined>;
type FetchImplementation = typeof fetch;

const PROVIDERS = new Set<EmailProviderName>([
  "disabled",
  "resend",
  "tencent_ses",
  "webhook",
]);

const BARE_MAILBOX = /^[a-z0-9.!#$%&'+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

function stagingEnvironment(env: RuntimeEnvironment) {
  return env.APP_ENV?.trim().toLowerCase() === "staging";
}

function stagingEmailAllowlist(env: RuntimeEnvironment): string[] | null {
  const raw = env.STAGING_EMAIL_ALLOWLIST;
  if (!raw || /[\r\n]/.test(raw)) return null;
  const recipients = raw.split(",").map(value => value.trim().toLowerCase());
  if (recipients.length > 50 || recipients.some(value => value.length > 254 || !BARE_MAILBOX.test(value))) return null;
  return recipients;
}

function placeholder(value: string | undefined) {
  return (
    !value ||
    /replace[-_ ]?with|change[-_ ]?me|your[-_ ]?(api|secret|domain)/i.test(
      value,
    )
  );
}

function validSender(value: string | undefined) {
  if (placeholder(value)) return false;
  return /^(?:[^<>]+\s<)?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(
    value?.trim() ?? "",
  );
}

function parsedUrl(value: string | undefined) {
  if (placeholder(value)) return null;
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

export function resolveEmailProvider(
  env: RuntimeEnvironment = process.env,
): EmailProviderName {
  const configured = env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (configured && PROVIDERS.has(configured as EmailProviderName)) {
    return configured as EmailProviderName;
  }
  if (env.EMAIL_DELIVERY_WEBHOOK_URL || env.EMAIL_DELIVERY_SECRET) {
    return "webhook";
  }
  return "disabled";
}

/**
 * Optional disaster-recovery provider. The fallback is only used when the
 * primary provider fails during the synchronous send phase (timeout, network
 * error, provider API error or explicit rejection). Once a provider has
 * accepted the email, no fallback is ever attempted.
 */
export function resolveFallbackEmailProvider(
  env: RuntimeEnvironment = process.env,
): EmailProviderName {
  const configured = env.FALLBACK_EMAIL_PROVIDER?.trim().toLowerCase();
  if (configured && PROVIDERS.has(configured as EmailProviderName)) {
    return configured as EmailProviderName;
  }
  return "disabled";
}

function providerConfigurationIssues(
  provider: EmailProviderName,
  env: RuntimeEnvironment,
): EmailProviderConfigurationIssue[] {
  const issues: EmailProviderConfigurationIssue[] = [];
  if (provider === "resend") {
    if (
      placeholder(env.RESEND_API_KEY) ||
      !env.RESEND_API_KEY?.trim().startsWith("re_")
    ) {
      issues.push({
        code: "resend_api_key_invalid",
        summary: "Resend API Key 尚未正确配置",
      });
    }
    if (!validSender(env.EMAIL_FROM)) {
      issues.push({
        code: "email_from_invalid",
        summary: "发件地址必须使用已经验证的邮箱域名",
      });
    }
  }
  if (provider === "tencent_ses") {
    if (placeholder(env.TENCENT_SES_SECRET_ID) || !(env.TENCENT_SES_SECRET_ID?.trim().length)) {
      issues.push({ code: "tencent_ses_secret_id_invalid", summary: "腾讯云邮件 SecretId 尚未配置" });
    }
    if (placeholder(env.TENCENT_SES_SECRET_KEY) || (env.TENCENT_SES_SECRET_KEY?.trim().length ?? 0) < 16) {
      issues.push({ code: "tencent_ses_secret_key_invalid", summary: "腾讯云邮件 SecretKey 尚未配置" });
    }
    const tencentFrom = env.TENCENT_SES_FROM?.trim() || env.EMAIL_FROM?.trim();
    if (!validSender(tencentFrom)) {
      issues.push({ code: "email_from_invalid", summary: "发件地址必须使用腾讯云已验证的发信地址" });
    }
    const templateId = env.TENCENT_SES_TEMPLATE_ID?.trim();
    if (templateId && !/^[1-9]\d*$/.test(templateId)) {
      issues.push({ code: "tencent_ses_template_id_invalid", summary: "腾讯云邮件模板 ID 必须是正整数" });
    }
    if (!templateId) {
      issues.push({ code: "tencent_ses_template_id_missing", summary: "腾讯云邮件模板 ID（TENCENT_SES_TEMPLATE_ID）未配置，验证码邮件将无法使用模板发送" });
    }
  }
  if (provider === "webhook") {
    const url = parsedUrl(env.EMAIL_DELIVERY_WEBHOOK_URL);
    if (!url || (env.APP_ENV === "production" && url.protocol !== "https:")) {
      issues.push({
        code: "email_webhook_url_invalid",
        summary: "生产邮件 Webhook 必须使用有效的 HTTPS 地址",
      });
    }
    if (
      placeholder(env.EMAIL_DELIVERY_SECRET) ||
      (env.EMAIL_DELIVERY_SECRET?.trim().length ?? 0) < 32
    ) {
      issues.push({
        code: "email_webhook_secret_invalid",
        summary: "邮件 Webhook 密钥至少需要 32 个字符",
      });
    }
  }
  return issues;
}

export function getEmailProviderConfigurationIssues(
  env: RuntimeEnvironment = process.env,
): EmailProviderConfigurationIssue[] {
  const issues: EmailProviderConfigurationIssue[] = [];
  const rawProvider = env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (rawProvider && !PROVIDERS.has(rawProvider as EmailProviderName)) {
    return [
      {
        code: "email_provider_invalid",
        summary: "邮件 Provider 必须是 disabled、resend、tencent_ses 或 webhook",
      },
    ];
  }

  const provider = resolveEmailProvider(env);
  if (provider === "disabled") {
    issues.push({
      code: "email_provider_disabled",
      summary: "正式邮件 Provider 尚未启用",
    });
    return issues;
  }

  if (stagingEnvironment(env) && !stagingEmailAllowlist(env)) {
    issues.push({
      code: "staging_email_allowlist_required",
      summary: "测试环境必须配置有效的精确收件人白名单",
    });
  }

  issues.push(...providerConfigurationIssues(provider, env));

  const fallback = resolveFallbackEmailProvider(env);
  if (fallback !== "disabled" && fallback === provider) {
    issues.push({
      code: "email_fallback_same_as_primary",
      summary: "备用邮件 Provider 不能与主 Provider 相同",
    });
  }
  if (fallback !== "disabled") {
    issues.push(...providerConfigurationIssues(fallback, env));
  }

  return issues;
}

export class EmailProviderRequestError extends Error {
  readonly provider: EmailProviderName;
  readonly status: number | null;
  readonly errorCode: string;

  constructor(input: {
    provider: EmailProviderName;
    status?: number | null;
    errorCode: string;
    message: string;
  }) {
    super(input.message);
    this.name = "EmailProviderRequestError";
    this.provider = input.provider;
    this.status = input.status ?? null;
    this.errorCode = input.errorCode;
  }
}

export function classifyEmailProviderError(error: unknown) {
  if (!(error instanceof EmailProviderRequestError)) return { retryable: true, category: "network_or_unknown" };
  const retryable = error.status === null || error.status === 408 || error.status === 429 || error.status >= 500;
  return { retryable, category: error.errorCode };
}

async function responseErrorCode(response: Response) {
  try {
    const body = (await response.json()) as {
      name?: unknown;
      code?: unknown;
    };
    const value =
      typeof body.name === "string"
        ? body.name
        : typeof body.code === "string"
          ? body.code
          : "request_failed";
    return value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  } catch {
    return "request_failed";
  }
}

async function sendViaProvider(
  provider: Exclude<EmailProviderName, "disabled">,
  input: TransactionalEmail,
  env: RuntimeEnvironment,
  fetchImplementation: FetchImplementation,
): Promise<EmailProviderResult> {
  const commonHeaders = {
    "content-type": "application/json",
    "idempotency-key": input.idempotencyKey,
  };

  if (provider === "resend") {
    const response = await fetchImplementation("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        ...commonHeaders,
        authorization: `Bearer ${env.RESEND_API_KEY?.trim()}`,
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM?.trim(),
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
        ...(env.EMAIL_REPLY_TO?.trim()
          ? { reply_to: env.EMAIL_REPLY_TO.trim() }
          : {}),
        ...(input.metadata.deliveryId
          ? {
              tags: [
                { name: "purpose", value: input.metadata.purpose },
                { name: "delivery_id", value: input.metadata.deliveryId },
              ],
            }
          : {}),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      throw new EmailProviderRequestError({
        provider,
        status: response.status,
        errorCode: await responseErrorCode(response),
        message: "Resend 请求失败",
      });
    }
    const body = (await response.json()) as { id?: unknown };
    return {
      provider,
      messageId: typeof body.id === "string" ? body.id : null,
    };
  }

  if (provider === "tencent_ses") {
    try {
      const templateRaw = env.TENCENT_SES_TEMPLATE_ID?.trim();
      const templateId = templateRaw ? Number(templateRaw) : undefined;
      const out = await sendViaTencentSes(
        {
          secretId: env.TENCENT_SES_SECRET_ID?.trim() ?? "",
          secretKey: env.TENCENT_SES_SECRET_KEY?.trim() ?? "",
          fromAddress: (env.TENCENT_SES_FROM?.trim() || env.EMAIL_FROM?.trim() || ""),
          region: env.TENCENT_SES_REGION?.trim() || undefined,
          host: env.TENCENT_SES_HOST?.trim() || undefined,
          replyTo: env.EMAIL_REPLY_TO?.trim() || null,
          templateId,
        },
        input,
        fetchImplementation,
      );
      return { provider, messageId: out.messageId };
    } catch (error) {
      const e = error as { status?: number; errorCode?: string; message?: string };
      throw new EmailProviderRequestError({
        provider,
        status: typeof e.status === "number" ? e.status : null,
        errorCode: e.errorCode ?? "request_failed",
        message: e.message ?? "腾讯云邮件请求失败",
      });
    }
  }

  const response = await fetchImplementation(
    env.EMAIL_DELIVERY_WEBHOOK_URL?.trim() ?? "",
    {
      method: "POST",
      headers: {
        ...commonHeaders,
        authorization: `Bearer ${env.EMAIL_DELIVERY_SECRET?.trim()}`,
        "idempotency-key": input.idempotencyKey,
      },
      body: JSON.stringify({
        schemaVersion: 1,
        to: input.to,
        purpose: input.metadata.purpose,
        code: input.metadata.code,
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) {
    throw new EmailProviderRequestError({
      provider,
      status: response.status,
      errorCode: await responseErrorCode(response),
      message: "邮件 Webhook 请求失败",
    });
  }
  const body = (await response.json().catch(() => null)) as {
    id?: unknown;
  } | null;
  return {
    provider,
    messageId: typeof body?.id === "string" ? body.id : null,
  };
}

function primaryFailureCode(error: unknown) {
  if (error instanceof EmailProviderRequestError) return error.errorCode;
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return "request_timeout";
  }
  return "network_error";
}

export async function sendTransactionalEmail(
  input: TransactionalEmail,
  options: {
    env?: RuntimeEnvironment;
    fetchImplementation?: FetchImplementation;
  } = {},
): Promise<EmailProviderResult> {
  const env = options.env ?? process.env;
  const primary = resolveEmailProvider(env);
  const issues = getEmailProviderConfigurationIssues(env);
  if (issues.length > 0 || primary === "disabled") {
    throw new EmailProviderRequestError({
      provider: primary,
      errorCode: issues[0]?.code ?? "email_provider_disabled",
      message: issues[0]?.summary ?? "正式邮件 Provider 尚未启用",
    });
  }

  // Apply once before either provider can run. A fallback must never widen
  // staging recipient scope, including security and lifecycle notifications.
  if (stagingEnvironment(env) && (
    /[\r\n]/.test(input.to)
    || !BARE_MAILBOX.test(input.to.trim())
    || !stagingEmailAllowlist(env)?.includes(input.to.trim().toLowerCase())
  )) {
    throw new EmailProviderRequestError({
      provider: primary,
      status: 403,
      errorCode: "staging_email_recipient_not_allowed",
      message: "测试环境只能向已授权的收件人发送邮件",
    });
  }

  const fetchImplementation = options.fetchImplementation ?? fetch;
  const fallback = resolveFallbackEmailProvider(env);

  try {
    return await sendViaProvider(primary, input, env, fetchImplementation);
  } catch (primaryError) {
    // Only a synchronous send failure may trigger the fallback. If no fallback
    // is configured, or the failure happened inside sendViaProvider and the
    // provider already accepted, we must not retry another provider.
    if (fallback === "disabled" || fallback === primary) {
      throw primaryError;
    }
    const primaryCode = primaryFailureCode(primaryError);
    try {
      const result = await sendViaProvider(fallback, input, env, fetchImplementation);
      return {
        ...result,
        fallbackReason: `${primary}_${primaryCode}->${fallback}`,
      };
    } catch (fallbackError) {
      const e = fallbackError as { message?: string };
      const merged = new EmailProviderRequestError({
        provider: fallback,
        status: fallbackError instanceof EmailProviderRequestError ? fallbackError.status : null,
        errorCode: fallbackError instanceof EmailProviderRequestError ? fallbackError.errorCode : "network_error",
        message: "主邮件服务 " + primary + " 失败（" + primaryCode + "），备用服务 " + fallback + " 也失败：" + (e?.message ?? "未知错误"),
      });
      throw merged;
    }
  }
}
