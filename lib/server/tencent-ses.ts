import { createHash, createHmac, randomUUID } from "node:crypto";

import type { TransactionalEmail } from "./email-provider";

/**
 * Tencent Cloud SES (Simple Email Service) HTTP API v3 provider.
 *
 * Dependency-free: signs requests with TC3-HMAC-SHA256 using node:crypto only.
 * Selected purely by configuration (EMAIL_PROVIDER=tencent_ses); no business
 * logic hard-codes a provider. Credentials are read from env and never logged.
 *
 * Docs (operator): create an SES sender domain/address, issue a sub-account
 * API key scoped to SES (ses:SendEmail), then set TENCENT_SES_SECRET_ID /
 * TENCENT_SES_SECRET_KEY in the repo-external env file.
 */

export const TENCENT_SES_DEFAULT_HOST = "ses.tencentcloudapi.com";
export const TENCENT_SES_VERSION = "2020-10-02";
export const TENCENT_SES_ACTION = "SendEmail";
export const TENCENT_SES_SERVICE = "ses";

export type TencentSesConfig = {
  secretId: string;
  secretKey: string;
  fromAddress: string;
  region?: string;
  host?: string;
  replyTo?: string | null;
  /** Required: Tencent SES content template id (e.g. 218646) whose only
   *  variable is {{code}}. Simple/Text/Html sending is deprecated by Tencent,
   *  so this provider only supports verification-code emails. */
  templateId?: number;
};

function sha256Hex(value: string) {
  return createHash("sha256").update(Buffer.from(value, "utf8")).digest("hex");
}
function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

/** Extract a bare address from either "Name <a@b>" or "a@b". */
export function bareAddress(value: string): string {
  const match = value.match(/<([^<>]+)>/);
  return (match ? match[1] : value).trim();
}

function ymd(date: Date) {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

export type SignedTencentRequest = {
  url: string;
  headers: Record<string, string>;
  body: string;
};

/**
 * Pure signing helper (timestamp injectable) so tests can assert a deterministic
 * Authorization header without any network access.
 */
export function buildSignedTencentSesRequest(
  config: TencentSesConfig,
  email: TransactionalEmail,
  options: { timestampSeconds?: number; messageId?: string } = {},
): SignedTencentRequest {
  const host = config.host ?? TENCENT_SES_DEFAULT_HOST;
  const timestamp = options.timestampSeconds ?? Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000);
  const dateStr = ymd(date);

  const templateId = config.templateId;
  const code = email.metadata.code;
  if (typeof templateId !== "number" || typeof code !== "string" || !code.length) {
    // Tencent SES defaults to template-only sending (Simple is deprecated).
    // Non-verification content must be routed to another provider instead.
    const templateRequired = new Error("tencent_ses_template_required") as Error & {
      errorCode?: string;
    };
    templateRequired.errorCode = "tencent_ses_template_required";
    throw templateRequired;
  }
  const payload = JSON.stringify({
    FromEmailAddress: config.fromAddress,
    Destination: [email.to],
    ...(config.replyTo ? { ReplyToAddresses: config.replyTo } : {}),
    Subject: email.subject,
    Template: {
      TemplateID: templateId,
      TemplateData: JSON.stringify({ code }),
    },
    TriggerType: 1,
  });

  const contentType = "application/json; charset=utf-8";
  const actionLower = TENCENT_SES_ACTION.toLowerCase();
  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-tc-action:${actionLower}\n`;
  const signedHeaders = "content-type;host;x-tc-action";
  const canonicalRequest = [
    "POST",
    "/",
    "",
    canonicalHeaders,
    signedHeaders,
    sha256Hex(payload),
  ].join("\n");

  const credentialScope = `${dateStr}/${TENCENT_SES_SERVICE}/tc3_request`;
  const stringToSign = [
    "TC3-HMAC-SHA256",
    String(timestamp),
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const secretDate = hmac(`TC3${config.secretKey}`, dateStr);
  const secretService = hmac(secretDate, TENCENT_SES_SERVICE);
  const secretSigning = hmac(secretService, "tc3_request");
  const signature = createHmac("sha256", secretSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization =
    `TC3-HMAC-SHA256 Credential=${config.secretId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: `https://${host}`,
    body: payload,
    headers: {
      "content-type": contentType,
      host,
      "x-tc-action": TENCENT_SES_ACTION,
      "x-tc-version": TENCENT_SES_VERSION,
      "x-tc-timestamp": String(timestamp),
      "x-tc-region": config.region ?? "ap-guangzhou",
      authorization,
    },
  };
}

type TencentResponse = {
  Response?: {
    MessageId?: string;
    RequestId?: string;
    Error?: { Code?: string; Message?: string };
  };
};

export type TencentSesSendResult = {
  messageId: string | null;
  requestId?: string | null;
};

export async function sendViaTencentSes(
  config: TencentSesConfig,
  email: TransactionalEmail,
  fetchImplementation: typeof fetch,
): Promise<TencentSesSendResult> {
  const signed = buildSignedTencentSesRequest(config, email, {
    messageId: randomUUID(),
  });
  const response = await fetchImplementation(signed.url, {
    method: "POST",
    headers: signed.headers,
    body: signed.body,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await response.json().catch(() => null)) as TencentResponse | null;
  const error = data?.Response?.Error;
  if (!response.ok || error) {
    const code = (error?.Code ?? `http_${response.status}`)
      .replace(/[^a-zA-Z0-9_.-]/g, "_")
      .slice(0, 64);
    throw { status: response.status, errorCode: code, message: error?.Message ?? "Tencent SES request failed" };
  }
  return {
    messageId: data?.Response?.MessageId ?? null,
    requestId: data?.Response?.RequestId ?? null,
  };
}
