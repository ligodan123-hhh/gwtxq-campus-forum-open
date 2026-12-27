import { createHash } from "node:crypto";

import { ApiError } from "@/lib/server/api-response";
import {
  EmailProviderRequestError,
  getEmailProviderConfigurationIssues,
  resolveEmailProvider,
  sendTransactionalEmail,
} from "@/lib/server/email-provider";
import {
  createEmailDeliveryAttempt,
  markEmailDeliveryAccepted,
  markEmailDeliveryFailed,
} from "@/lib/server/email-observability";
import { testCodesEnabled } from "@/lib/server/test-mode";
import { captureProductionEvent } from "@/lib/server/monitoring";

type VerificationPurpose = "account" | "campus_identity" | "password_reset";

const COPY: Record<
  VerificationPurpose,
  { subject: string; heading: string; description: string }
> = {
  account: {
    subject: "你的校园同学圈验证码",
    heading: "邮箱验证码",
    description: "你正在验证校园同学圈账号邮箱。",
  },
  campus_identity: {
    subject: "你的校园邮箱核验验证码",
    heading: "校园邮箱核验验证码",
    description: "校园邮箱仅作为身份申请的辅助证据，不会自动授予学生身份。",
  },
  password_reset: {
    subject: "你的校园同学圈密码重置验证码",
    heading: "密码重置验证码",
    description: "如果不是你本人发起，请忽略这封邮件并保留原密码。",
  },
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function cnSendTime(date = new Date()) {
  // China Standard Time is UTC+8 with no DST.
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(
    shifted.getUTCDate(),
  )} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}（北京时间）`;
}

function renderEmailHtml(input: {
  heading: string;
  description: string;
  content?: string;
}) {
  return `<div lang="zh-CN" style="font-family:Arial,'Microsoft YaHei',sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#172033"><header style="margin-bottom:18px"><p style="margin:0;color:#0f766e;font-size:15px;font-weight:700">校园同学圈</p></header><main><h1 style="margin:0 0 12px;font-size:22px;line-height:1.4">${escapeHtml(input.heading)}</h1><p style="margin:0 0 18px;color:#5b6475;font-size:14px;line-height:1.7">${escapeHtml(input.description)}</p>${input.content ?? ""}</main><footer style="margin-top:20px;border-top:1px solid #e5e7eb;padding-top:14px;color:#7c8799;font-size:12px;line-height:1.7">校园同学圈是非学校官方的同学社区。本邮件仅用于账号验证或安全通知。</footer></div>`;
}

export function emailDeliveryAvailable() {
  return (
    testCodesEnabled() || getEmailProviderConfigurationIssues().length === 0
  );
}

export function assertEmailDeliveryAvailable() {
  if (emailDeliveryAvailable()) return;
  throw new ApiError(
    503,
    "email_delivery_unavailable",
    "邮件服务暂未配置，请稍后再试。",
  );
}

async function createTrackedAttempt(input: {
  to: string;
  purpose: "account" | "campus_identity" | "password_reset" | "security" | "deletion" | "mfa";
  idempotencyKey: string;
}) {
  try {
    return await createEmailDeliveryAttempt(input);
  } catch (error) {
    await captureProductionEvent({
      category: "email",
      event: "delivery_observability_create_failed",
      result: "failure",
      error,
      metadata: { purpose: input.purpose },
    });
    throw new ApiError(
      502,
      "email_delivery_failed",
      "邮件暂时发送失败，请稍后重试。",
    );
  }
}

export async function deliverVerificationCode(input: {
  to: string;
  code: string;
  purpose: VerificationPurpose;
}) {
  if (testCodesEnabled()) {
    return { provider: "test" as const, messageId: null };
  }

  assertEmailDeliveryAvailable();
  const copy = COPY[input.purpose];
  const code = escapeHtml(input.code);
  const sentAt = cnSendTime();
  const latestNote = "如收到多封验证码邮件，请使用最新一封，更早的验证码会失效。";
  const text = `校园同学圈\n\n${copy.heading}\n\n验证码：${input.code}\n\n验证码 10 分钟内有效，请勿告诉他人。\n发送时间：${sentAt}\n${latestNote}\n${copy.description}\n\n校园同学圈是非学校官方的同学社区。本邮件仅用于账号验证或安全通知。`;
  const html = renderEmailHtml({
    heading: copy.heading,
    description: copy.description,
    content: `<div style="border:1px solid #ccece5;border-radius:12px;background:#f3fbf9;padding:16px;text-align:center;font-family:Consolas,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:.18em;color:#0f766e">${code}</div><p style="margin:14px 0 0;color:#5b6475;font-size:13px;line-height:1.7">验证码 10 分钟内有效，请勿告诉他人。</p><p style="margin:8px 0 0;color:#5b6475;font-size:13px;line-height:1.7">发送时间：${sentAt}</p><p style="margin:6px 0 0;color:#5b6475;font-size:13px;line-height:1.7">${latestNote}</p>`,
  });
  const idempotencyKey = `verification/${input.purpose}/${createHash("sha256")
    .update(`${input.to.toLowerCase()}:${input.code}`)
    .digest("hex")}`;
  const deliveryId = await createTrackedAttempt({
    to: input.to,
    purpose: input.purpose,
    idempotencyKey,
  });
  try {
    const result = await sendTransactionalEmail({
      to: input.to,
      subject: copy.subject,
      text,
      html,
      idempotencyKey,
      metadata: { ...input, deliveryId },
    });
    await markEmailDeliveryAccepted({
      deliveryId,
      providerMessageId: result.messageId,
      ...(result.fallbackReason ? {
        provider: result.provider,
        providerAttempts: `${resolveEmailProvider()};${result.provider}`,
        fallbackReason: result.fallbackReason,
      } : {}),
    }).catch((error) =>
      captureProductionEvent({
        category: "email",
        event: "delivery_observability_update_failed",
        result: "failure",
        error,
        metadata: { purpose: input.purpose },
      }),
    );
    return { ...result, deliveryId };
  } catch (error) {
    const providerCode =
      error instanceof EmailProviderRequestError
        ? error.errorCode
        : error instanceof DOMException && error.name === "TimeoutError"
          ? "request_timeout"
          : "network_error";
    await markEmailDeliveryFailed({
      deliveryId,
      reason: providerCode,
    }).catch(() => undefined);
    await captureProductionEvent({ category: "email", event: "verification_delivery_failed", result: "failure", error, metadata: { purpose: input.purpose, provider: resolveEmailProvider() } });
    throw new ApiError(
      502,
      "email_delivery_failed",
      "验证码发送失败，请稍后再试。",
      {
        provider: resolveEmailProvider(),
        providerCode,
      },
    );
  }
}

type SecurityTemplate = "password_changed" | "deletion_requested" | "deletion_cancelled" | "mfa_changed";

const SECURITY_COPY: Record<SecurityTemplate, { subject: string; heading: string; description: string }> = {
  password_changed: { subject: "校园同学圈账号密码已更新", heading: "账号密码已更新", description: "如果不是你本人操作，请立即使用找回密码并联系平台安全渠道。" },
  deletion_requested: { subject: "校园同学圈账号注销申请", heading: "账号注销已进入冷静期", description: "冷静期内仍可登录账号并取消注销；到期后平台将按数据保留策略处理。" },
  deletion_cancelled: { subject: "校园同学圈账号注销已取消", heading: "账号注销已取消", description: "你的账号已经恢复正常使用。" },
  mfa_changed: { subject: "校园同学圈后台 MFA 安全通知", heading: "后台 MFA 设置已变更", description: "如果不是你本人或经授权的创始人操作，请立即联系另一位创始人并停用相关后台会话。" },
};

export async function deliverSecurityNotification(input: { to: string; template: SecurityTemplate; eventId: string }) {
  if (testCodesEnabled()) return { provider: "test" as const, messageId: null };
  assertEmailDeliveryAvailable();
  const copy = SECURITY_COPY[input.template];
  const text = `${copy.heading}\n\n${copy.description}\n\n校园同学圈是非学校官方的同学社区。`;
  const html = renderEmailHtml({
    heading: copy.heading,
    description: copy.description,
  });
  const purpose = input.template === "mfa_changed" ? "mfa" : input.template.startsWith("deletion") ? "deletion" : "security";
  const idempotencyKey = `security/${input.template}/${input.eventId}`;
  const deliveryId = await createTrackedAttempt({ to: input.to, purpose, idempotencyKey });
  try {
    const result = await sendTransactionalEmail({ to: input.to, subject: copy.subject, text, html, idempotencyKey, metadata: { purpose, deliveryId } });
    await markEmailDeliveryAccepted({
      deliveryId,
      providerMessageId: result.messageId,
      ...(result.fallbackReason ? {
        provider: result.provider,
        providerAttempts: `${resolveEmailProvider()};${result.provider}`,
        fallbackReason: result.fallbackReason,
      } : {}),
    }).catch((error) =>
      captureProductionEvent({ category: "email", event: "delivery_observability_update_failed", result: "failure", error, metadata: { purpose } }),
    );
    return { ...result, deliveryId };
  } catch (error) {
    const reason = error instanceof EmailProviderRequestError ? error.errorCode : "network_error";
    await markEmailDeliveryFailed({ deliveryId, reason }).catch(() => undefined);
    await captureProductionEvent({ category: "email", event: "security_delivery_failed", result: "failure", error, metadata: { template: input.template, provider: resolveEmailProvider() } });
    throw new ApiError(502, "email_delivery_failed", "安全通知邮件发送失败。" );
  }
}
