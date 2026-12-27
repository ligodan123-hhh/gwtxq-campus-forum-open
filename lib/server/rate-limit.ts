import { createHash } from "node:crypto";

import { and, eq, gt, inArray, like, sql } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import { rateLimitBuckets } from "@/lib/server/db/schema";
import { timestampParam } from "@/lib/server/db/sql-params";
import type { ModerationCapability } from "@/lib/moderation";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type AuthRateLimitPolicyKey =
  | "registration_ip"
  | "registration_device"
  | "registration_email"
  | "verification_resend_ip"
  | "verification_resend_device"
  | "verification_resend_email"
  | "verification_submit_ip"
  | "verification_submit_device"
  | "verification_submit_email"
  | "login_ip"
  | "login_device"
  | "login_account"
  | "password_reset_request_ip"
  | "password_reset_request_device"
  | "password_reset_request_email"
  | "password_reset_confirm_ip"
  | "password_reset_confirm_device"
  | "password_reset_confirm_email";

type AuthRateLimitPolicy = {
  id: AuthRateLimitPolicyKey;
  label: string;
  dimension: "ip" | "device" | "account";
  limit: number;
  windowMs: number;
  message: string;
};

export const AUTH_SECURITY_POLICY = {
  verificationCodeTtlMs: 10 * MINUTE,
  verificationResendIntervalMs: MINUTE,
  limits: {
    registration_ip: { id: "registration_ip", label: "注册 · 共享网络", dimension: "ip", limit: 120, windowMs: HOUR, message: "当前网络注册请求较多，请稍后再试。" },
    registration_device: { id: "registration_device", label: "注册 · 当前设备", dimension: "device", limit: 12, windowMs: HOUR, message: "当前设备注册尝试过于频繁，请稍后再试。" },
    registration_email: { id: "registration_email", label: "注册 · 邮箱", dimension: "account", limit: 6, windowMs: HOUR, message: "该邮箱注册尝试过于频繁，请稍后再试。" },
    verification_resend_ip: { id: "verification_resend_ip", label: "验证码重发 · 共享网络", dimension: "ip", limit: 300, windowMs: HOUR, message: "当前网络验证码请求较多，请稍后再试。" },
    verification_resend_device: { id: "verification_resend_device", label: "验证码重发 · 当前设备", dimension: "device", limit: 20, windowMs: HOUR, message: "当前设备验证码请求过于频繁，请稍后再试。" },
    verification_resend_email: { id: "verification_resend_email", label: "验证码重发 · 邮箱", dimension: "account", limit: 5, windowMs: HOUR, message: "该邮箱验证码请求过于频繁，请稍后再试。" },
    verification_submit_ip: { id: "verification_submit_ip", label: "验证码校验 · 共享网络", dimension: "ip", limit: 300, windowMs: 15 * MINUTE, message: "当前网络验证请求较多，请稍后再试。" },
    verification_submit_device: { id: "verification_submit_device", label: "验证码校验 · 当前设备", dimension: "device", limit: 30, windowMs: 15 * MINUTE, message: "当前设备验证尝试过于频繁，请稍后再试。" },
    verification_submit_email: { id: "verification_submit_email", label: "验证码校验 · 邮箱", dimension: "account", limit: 10, windowMs: 15 * MINUTE, message: "验证码尝试次数过多，请稍后再试。" },
    login_ip: { id: "login_ip", label: "登录 · 共享网络", dimension: "ip", limit: 300, windowMs: 15 * MINUTE, message: "当前网络登录请求较多，请稍后再试。" },
    login_device: { id: "login_device", label: "登录 · 当前设备", dimension: "device", limit: 40, windowMs: 15 * MINUTE, message: "当前设备登录尝试过于频繁，请稍后再试。" },
    login_account: { id: "login_account", label: "登录失败 · 账号", dimension: "account", limit: 10, windowMs: 15 * MINUTE, message: "该账号登录失败次数过多，请稍后再试。" },
    password_reset_request_ip: { id: "password_reset_request_ip", label: "找回密码 · 共享网络", dimension: "ip", limit: 300, windowMs: HOUR, message: "当前网络找回密码请求较多，请稍后再试。" },
    password_reset_request_device: { id: "password_reset_request_device", label: "找回密码 · 当前设备", dimension: "device", limit: 20, windowMs: HOUR, message: "当前设备找回密码请求过于频繁，请稍后再试。" },
    password_reset_request_email: { id: "password_reset_request_email", label: "找回密码 · 邮箱", dimension: "account", limit: 5, windowMs: HOUR, message: "该邮箱找回密码请求过于频繁，请稍后再试。" },
    password_reset_confirm_ip: { id: "password_reset_confirm_ip", label: "密码重置 · 共享网络", dimension: "ip", limit: 300, windowMs: HOUR, message: "当前网络密码重置请求较多，请稍后再试。" },
    password_reset_confirm_device: { id: "password_reset_confirm_device", label: "密码重置 · 当前设备", dimension: "device", limit: 30, windowMs: HOUR, message: "当前设备密码重置尝试过于频繁，请稍后再试。" },
    password_reset_confirm_email: { id: "password_reset_confirm_email", label: "密码重置 · 邮箱", dimension: "account", limit: 10, windowMs: HOUR, message: "该邮箱密码重置尝试过于频繁，请稍后再试。" },
  } satisfies Record<AuthRateLimitPolicyKey, AuthRateLimitPolicy>,
} as const;

const COMMUNITY_MUTATION_LIMITS: Record<ModerationCapability, { limit: number; windowMs: number }> = {
  "content.publish": { limit: 30, windowMs: 10 * MINUTE },
  "content.edit": { limit: 60, windowMs: 10 * MINUTE },
  "comment.publish": { limit: 60, windowMs: 10 * MINUTE },
  "message.send": { limit: 180, windowMs: 5 * MINUTE },
  "conversation.create": { limit: 30, windowMs: HOUR },
  "circle.create": { limit: 5, windowMs: 24 * HOUR },
  "circle.manage": { limit: 120, windowMs: 10 * MINUTE },
  "circle.join": { limit: 60, windowMs: 10 * MINUTE },
  "activity.publish": { limit: 10, windowMs: 24 * HOUR },
  "activity.signup": { limit: 30, windowMs: HOUR },
  "activity.manage": { limit: 60, windowMs: HOUR },
  "workflow.create": { limit: 60, windowMs: 10 * MINUTE },
  "workflow.resolve": { limit: 90, windowMs: 10 * MINUTE },
  "social.interact": { limit: 240, windowMs: 10 * MINUTE },
  "profile.public_update": { limit: 30, windowMs: 10 * MINUTE },
  "profile.private_update": { limit: 30, windowMs: 10 * MINUTE },
  "media.upload": { limit: 30, windowMs: 10 * MINUTE },
};

function anonymize(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function requestIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

export function requestClientInstance(request: Request) {
  const value = request.headers.get("x-client-instance-id")?.trim() ?? "";
  return /^[a-zA-Z0-9_-]{16,80}$/.test(value) ? value : "";
}

async function upsertMetric(input: { key: string; resetAt: Date; replace?: boolean }) {
  const now = new Date();
  await getDatabase().insert(rateLimitBuckets)
    .values({ key: input.key, count: 1, resetAt: input.resetAt, updatedAt: now })
    .onConflictDoUpdate({
      target: rateLimitBuckets.key,
      set: {
        count: input.replace ? 1 : sql<number>`${rateLimitBuckets.count} + 1`,
        resetAt: input.resetAt,
        updatedAt: now,
      },
    });
}

async function recordRateLimitRejection(input: { policyId: string; subjectKey: string; resetAt: Date }) {
  const hour = new Date();
  hour.setMinutes(0, 0, 0);
  await Promise.all([
    upsertMetric({ key: `metric:429:${input.policyId}:${hour.toISOString()}`, resetAt: new Date(hour.getTime() + 25 * HOUR) }),
    upsertMetric({ key: `metric:active:${input.policyId}:${anonymize(input.subjectKey)}`, resetAt: input.resetAt, replace: true }),
  ]).catch(() => undefined);
}

export async function enforceRateLimit(input: { key: string; limit: number; windowMs: number; message?: string; policyId?: string }) {
  const key = anonymize(input.key);
  const now = new Date();
  const resetAt = new Date(now.getTime() + input.windowMs);
  const encodedNow = timestampParam(now, rateLimitBuckets.resetAt);
  const encodedResetAt = timestampParam(resetAt, rateLimitBuckets.resetAt);
  const [bucket] = await getDatabase().insert(rateLimitBuckets)
    .values({ key, count: 1, resetAt, updatedAt: now })
    .onConflictDoUpdate({
      target: rateLimitBuckets.key,
      set: {
        count: sql<number>`case when ${rateLimitBuckets.resetAt} <= ${encodedNow} then 1 else ${rateLimitBuckets.count} + 1 end`,
        resetAt: sql<Date>`case when ${rateLimitBuckets.resetAt} <= ${encodedNow} then ${encodedResetAt} else ${rateLimitBuckets.resetAt} end`,
        updatedAt: now,
      },
    }).returning();

  if (bucket && bucket.count > input.limit && bucket.resetAt > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt.getTime() - now.getTime()) / 1_000));
    if (input.policyId) await recordRateLimitRejection({ policyId: input.policyId, subjectKey: input.key, resetAt: bucket.resetAt });
    throw new ApiError(429, "rate_limited", input.message ?? "操作太频繁，请稍后再试。", {
      retryAfterSeconds,
      resetAt: bucket.resetAt.toISOString(),
      serverTime: now.toISOString(),
      ...(input.policyId ? { policyId: input.policyId } : {}),
    });
  }
  return bucket;
}

export async function clearRateLimit(key: string) {
  await getDatabase()
    .delete(rateLimitBuckets)
    .where(eq(rateLimitBuckets.key, anonymize(key)));
}

export async function clearAuthAccountRateLimit(
  policy: AuthRateLimitPolicyKey,
  subject: string,
) {
  const definition = AUTH_SECURITY_POLICY.limits[policy];
  if (definition.dimension !== "account") {
    throw new Error(`Only account-scoped auth limits can be cleared: ${policy}`);
  }
  await clearRateLimit(`auth:${definition.id}:${subject.trim().toLowerCase()}`);
}

export async function enforceAuthRateLimits(input: {
  request: Request;
  attempts: Array<{ policy: AuthRateLimitPolicyKey; subject?: string }>;
  testMode?: boolean;
}) {
  await Promise.all(input.attempts.map(({ policy: policyKey, subject }) => {
    const policy = AUTH_SECURITY_POLICY.limits[policyKey];
    const resolvedSubject = policy.dimension === "ip"
      ? requestIp(input.request)
      : policy.dimension === "device"
        ? requestClientInstance(input.request)
        : subject?.trim().toLowerCase() || "unknown";
    // A browser that cannot persist a device identifier still receives the
    // high-threshold IP and account protections. Do not silently turn the
    // low device threshold into a shared-campus-IP threshold.
    if (policy.dimension === "device" && !resolvedSubject) return Promise.resolve();
    return enforceRateLimit({
      key: `auth:${policy.id}:${resolvedSubject}`,
      limit: input.testMode ? 1_000 : policy.limit,
      windowMs: policy.windowMs,
      message: policy.message,
      policyId: policy.id,
    });
  }));
}

export function cooldownApiError(input: { resetAt: Date; message: string; code?: string; policyId: string }) {
  const now = new Date();
  return new ApiError(429, input.code ?? "code_cooldown", input.message, {
    retryAfterSeconds: Math.max(1, Math.ceil((input.resetAt.getTime() - now.getTime()) / 1_000)),
    resetAt: input.resetAt.toISOString(),
    serverTime: now.toISOString(),
    policyId: input.policyId,
  });
}

export type RateLimitObservability = {
  verificationResendIntervalSeconds: number;
  policies: Array<{ id: AuthRateLimitPolicyKey; label: string; limit: number; windowSeconds: number }>;
  activeTemporaryRestrictions: number;
  recent429Total24h: number;
  recent429ByPolicy: Array<{ id: AuthRateLimitPolicyKey; label: string; count: number }>;
};

export async function getRateLimitObservability(): Promise<RateLimitObservability> {
  const now = new Date();
  const policies = Object.values(AUTH_SECURITY_POLICY.limits);
  const hourKeys: string[] = [];
  for (let offset = 0; offset < 24; offset += 1) {
    const hour = new Date(now.getTime() - offset * HOUR);
    hour.setMinutes(0, 0, 0);
    for (const policy of policies) hourKeys.push(`metric:429:${policy.id}:${hour.toISOString()}`);
  }
  const [metricRows, [activeRow]] = await Promise.all([
    getDatabase().select({ key: rateLimitBuckets.key, count: rateLimitBuckets.count }).from(rateLimitBuckets).where(inArray(rateLimitBuckets.key, hourKeys)),
    getDatabase().select({ count: sql<number>`count(*)::int` }).from(rateLimitBuckets).where(and(like(rateLimitBuckets.key, "metric:active:%"), gt(rateLimitBuckets.resetAt, now))),
  ]);
  const counts = new Map<AuthRateLimitPolicyKey, number>();
  for (const row of metricRows) {
    const id = row.key.split(":")[2] as AuthRateLimitPolicyKey | undefined;
    if (!id || !(id in AUTH_SECURITY_POLICY.limits)) continue;
    counts.set(id, (counts.get(id) ?? 0) + row.count);
  }
  const recent429ByPolicy = policies
    .map((policy) => ({ id: policy.id, label: policy.label, count: counts.get(policy.id) ?? 0 }))
    .filter((item) => item.count > 0);
  return {
    verificationResendIntervalSeconds: AUTH_SECURITY_POLICY.verificationResendIntervalMs / 1_000,
    policies: policies.map((policy) => ({ id: policy.id, label: policy.label, limit: policy.limit, windowSeconds: policy.windowMs / 1_000 })),
    activeTemporaryRestrictions: Number(activeRow?.count ?? 0),
    recent429Total24h: recent429ByPolicy.reduce((sum, item) => sum + item.count, 0),
    recent429ByPolicy,
  };
}

export async function enforceCommunityMutationRateLimit(userId: string, capability: ModerationCapability) {
  const policy = COMMUNITY_MUTATION_LIMITS[capability];
  await enforceRateLimit({ key: `community-mutation:${capability}:${userId}`, ...policy, message: "操作太频繁，请稍后再试。系统已保护你的账号和社区数据。" });
}
