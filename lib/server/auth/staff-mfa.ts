import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import QRCode from "qrcode";

import { ApiError } from "@/lib/server/api-response";
import { hashSecret } from "@/lib/server/auth/password";
import { sessionCookieUsesSecureTransport } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  platformAuditLogs,
  staffAccounts,
  staffMfaChallenges,
  staffMfaCredentials,
  staffMfaRecoveryCodes,
} from "@/lib/server/db/schema";
import { testCodesEnabled } from "@/lib/server/test-mode";
import { deliverSecurityNotification } from "@/lib/server/email-delivery";

const MFA_CHALLENGE_COOKIE = "gdufs_staff_mfa_challenge";
const CHALLENGE_TTL_MS = 10 * 60 * 1_000;
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const MAX_CHALLENGE_ATTEMPTS = 8;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function configuredEncryptionKey() {
  const value = process.env.STAFF_TOTP_ENCRYPTION_KEY?.trim();
  if (value) {
    if (/^[a-f\d]{64}$/i.test(value)) return Buffer.from(value, "hex");
    const decoded = Buffer.from(value, "base64");
    if (decoded.length === 32) return decoded;
    throw new Error("STAFF_TOTP_ENCRYPTION_KEY 必须是 32 字节密钥。");
  }
  if (process.env.NODE_ENV === "production" || !["local", "local-test", "development", "test"].includes(process.env.APP_ENV ?? "")) {
    throw new Error("生产环境必须配置 STAFF_TOTP_ENCRYPTION_KEY。");
  }
  return createHash("sha256")
    .update(
      `gdufs-staff-totp:${process.env.STAFF_CAPTCHA_SECRET ?? process.env.LOCAL_SEED_PASSWORD ?? "local-only"}`,
    )
    .digest();
}

function encryptSecret(staffAccountId: string, secret: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", configuredEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(`staff-mfa:${staffAccountId}:v1`, "utf8"));
  const encrypted = Buffer.concat([cipher.update(secret), cipher.final()]);
  return {
    encryptedSecret: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion: 1,
  };
}

function decryptSecret(
  staffAccountId: string,
  credential: {
    encryptedSecret: string;
    iv: string;
    authTag: string;
    keyVersion: number;
  },
) {
  if (credential.keyVersion !== 1) throw new Error("不支持的后台 MFA 密钥版本。");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    configuredEncryptionKey(),
    Buffer.from(credential.iv, "base64"),
  );
  decipher.setAAD(Buffer.from(`staff-mfa:${staffAccountId}:v1`, "utf8"));
  decipher.setAuthTag(Buffer.from(credential.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(credential.encryptedSecret, "base64")),
    decipher.final(),
  ]);
}

function encodeBase32(value: Buffer) {
  let bits = "";
  for (const byte of value) bits += byte.toString(2).padStart(8, "0");
  let output = "";
  for (let index = 0; index < bits.length; index += 5) {
    output += BASE32_ALPHABET[Number.parseInt(bits.slice(index, index + 5).padEnd(5, "0"), 2)];
  }
  return output;
}

function hotp(secret: Buffer, counter: bigint) {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(counter);
  const digest = createHmac("sha1", secret).update(buffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** TOTP_DIGITS;
  return String(value).padStart(TOTP_DIGITS, "0");
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function normalizeRecoveryCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function createRecoveryCodes() {
  return Array.from({ length: 10 }, () => {
    const value = randomBytes(8).toString("base64url").toUpperCase().slice(0, 12);
    return `${value.slice(0, 4)}-${value.slice(4, 8)}-${value.slice(8, 12)}`;
  });
}

async function audit(input: {
  staffAccountId: string;
  action: string;
  metadata?: Record<string, string | number | boolean | null>;
}) {
  await getDatabase().insert(platformAuditLogs).values({
    actorStaffId: input.staffAccountId,
    capability: "platform.admin",
    action: input.action,
    targetType: "staff_mfa",
    targetId: input.staffAccountId,
    reason: "后台账号安全事件",
    metadata: input.metadata ?? {},
  });
}

export async function getStaffMfaState(staffAccountId: string) {
  const [credential] = await getDatabase()
    .select()
    .from(staffMfaCredentials)
    .where(eq(staffMfaCredentials.staffAccountId, staffAccountId))
    .limit(1);
  return {
    configured: Boolean(credential),
    enrolled: Boolean(credential?.enrolledAt),
    enrolledAt: credential?.enrolledAt ?? null,
  };
}

export async function createStaffMfaChallenge(input: {
  staffAccountId: string;
  purpose: "login" | "enrollment" | "reauthentication";
}) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
  const [challenge] = await getDatabase()
    .insert(staffMfaChallenges)
    .values({
      staffAccountId: input.staffAccountId,
      purpose: input.purpose,
      tokenHash: hashSecret(token),
      expiresAt,
    })
    .returning({ id: staffMfaChallenges.id });
  (await cookies()).set(MFA_CHALLENGE_COOKIE, token, {
    httpOnly: true,
    secure: await sessionCookieUsesSecureTransport(),
    sameSite: "strict",
    path: "/",
    expires: expiresAt,
  });
  return challenge.id;
}

async function requireChallenge(challengeId: string) {
  const token = (await cookies()).get(MFA_CHALLENGE_COOKIE)?.value;
  if (!token) throw new ApiError(401, "mfa_challenge_missing", "MFA 验证已过期，请重新登录。");
  const [challenge] = await getDatabase()
    .select()
    .from(staffMfaChallenges)
    .where(
      and(
        eq(staffMfaChallenges.id, challengeId),
        eq(staffMfaChallenges.tokenHash, hashSecret(token)),
        gt(staffMfaChallenges.expiresAt, new Date()),
        isNull(staffMfaChallenges.consumedAt),
      ),
    )
    .limit(1);
  if (!challenge || challenge.attemptCount >= MAX_CHALLENGE_ATTEMPTS) {
    throw new ApiError(401, "mfa_challenge_invalid", "MFA 验证已失效，请重新登录。");
  }
  return challenge;
}

export async function prepareMfaEnrollment(challengeId: string) {
  const challenge = await requireChallenge(challengeId);
  const db = getDatabase();
  const [account] = await db
    .select({ email: staffAccounts.email, displayName: staffAccounts.displayName })
    .from(staffAccounts)
    .where(eq(staffAccounts.id, challenge.staffAccountId))
    .limit(1);
  if (!account) throw new ApiError(404, "staff_account_missing", "后台账号不存在。");
  let [credential] = await db
    .select()
    .from(staffMfaCredentials)
    .where(eq(staffMfaCredentials.staffAccountId, challenge.staffAccountId))
    .limit(1);
  if (!credential) {
    const encrypted = encryptSecret(challenge.staffAccountId, randomBytes(20));
    [credential] = await db
      .insert(staffMfaCredentials)
      .values({ staffAccountId: challenge.staffAccountId, ...encrypted })
      .returning();
  }
  const rawSecret = decryptSecret(challenge.staffAccountId, credential);
  const testCode = testCodesEnabled()
    ? hotp(rawSecret, BigInt(Math.floor(Date.now() / 1_000 / TOTP_STEP_SECONDS)))
    : undefined;
  if (credential.enrolledAt) {
    return { enrolled: true, secret: null, otpauthUri: null, qrDataUrl: null, testCode };
  }
  const secret = encodeBase32(rawSecret);
  const label = encodeURIComponent(`校园同学圈:${account.email}`);
  const issuer = encodeURIComponent("校园同学圈治理后台");
  const otpauthUri = `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 256,
  });
  return { enrolled: false, secret, otpauthUri, qrDataUrl, testCode };
}

async function verifyTotp(staffAccountId: string, code: string) {
  const db = getDatabase();
  const [credential] = await db
    .select()
    .from(staffMfaCredentials)
    .where(eq(staffMfaCredentials.staffAccountId, staffAccountId))
    .limit(1);
  if (!credential) return false;
  const secret = decryptSecret(staffAccountId, credential);
  const currentCounter = BigInt(Math.floor(Date.now() / 1_000 / TOTP_STEP_SECONDS));
  const previous = !testCodesEnabled() && credential.lastAcceptedCounter
    ? BigInt(credential.lastAcceptedCounter)
    : BigInt(-1);
  for (const offset of [BigInt(-1), BigInt(0), BigInt(1)]) {
    const counter = currentCounter + offset;
    if (counter <= previous || !safeEqual(hotp(secret, counter), code)) continue;
    const changed = await db
      .update(staffMfaCredentials)
      .set({ lastAcceptedCounter: counter.toString(), updatedAt: new Date() })
      .where(
        and(
          eq(staffMfaCredentials.staffAccountId, staffAccountId),
          credential.lastAcceptedCounter
            ? eq(staffMfaCredentials.lastAcceptedCounter, credential.lastAcceptedCounter)
            : isNull(staffMfaCredentials.lastAcceptedCounter),
        ),
      )
      .returning({ id: staffMfaCredentials.staffAccountId });
    return changed.length === 1;
  }
  return false;
}

async function consumeRecoveryCode(staffAccountId: string, code: string) {
  const codeHash = hashSecret(normalizeRecoveryCode(code));
  const [consumed] = await getDatabase()
    .update(staffMfaRecoveryCodes)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(staffMfaRecoveryCodes.staffAccountId, staffAccountId),
        eq(staffMfaRecoveryCodes.codeHash, codeHash),
        isNull(staffMfaRecoveryCodes.consumedAt),
      ),
    )
    .returning({ id: staffMfaRecoveryCodes.id });
  return Boolean(consumed);
}

export async function verifyStaffMfaChallenge(input: {
  challengeId: string;
  code: string;
  allowRecovery: boolean;
}) {
  const challenge = await requireChallenge(input.challengeId);
  const db = getDatabase();
  const normalizedCode = input.code.replace(/\s/g, "");
  const valid = /^\d{6}$/.test(normalizedCode)
    ? await verifyTotp(challenge.staffAccountId, normalizedCode)
    : input.allowRecovery
      ? await consumeRecoveryCode(challenge.staffAccountId, normalizedCode)
      : false;
  if (!valid) {
    await db
      .update(staffMfaChallenges)
      .set({ attemptCount: sql`${staffMfaChallenges.attemptCount} + 1` })
      .where(eq(staffMfaChallenges.id, challenge.id));
    await audit({ staffAccountId: challenge.staffAccountId, action: "staff_mfa_failed" });
    throw new ApiError(401, "mfa_code_invalid", "动态验证码或恢复码不正确。");
  }
  await db
    .update(staffMfaChallenges)
    .set({ consumedAt: new Date() })
    .where(eq(staffMfaChallenges.id, challenge.id));
  (await cookies()).delete(MFA_CHALLENGE_COOKIE);
  await audit({
    staffAccountId: challenge.staffAccountId,
    action: "staff_mfa_verified",
    metadata: { purpose: challenge.purpose, usedRecoveryCode: !/^\d{6}$/.test(normalizedCode) },
  });
  return { staffAccountId: challenge.staffAccountId, purpose: challenge.purpose };
}

export async function completeMfaEnrollment(staffAccountId: string) {
  const codes = createRecoveryCodes();
  const db = getDatabase();
  await db.transaction(async (tx) => {
    await tx
      .update(staffMfaCredentials)
      .set({ enrolledAt: new Date(), updatedAt: new Date() })
      .where(eq(staffMfaCredentials.staffAccountId, staffAccountId));
    await tx
      .delete(staffMfaRecoveryCodes)
      .where(eq(staffMfaRecoveryCodes.staffAccountId, staffAccountId));
    await tx.insert(staffMfaRecoveryCodes).values(
      codes.map((code) => ({
        staffAccountId,
        codeHash: hashSecret(normalizeRecoveryCode(code)),
      })),
    );
  });
  await audit({ staffAccountId, action: "staff_mfa_enrolled" });
  const [account] = await db
    .select({ email: staffAccounts.email })
    .from(staffAccounts)
    .where(eq(staffAccounts.id, staffAccountId))
    .limit(1);
  if (account?.email) {
    await deliverSecurityNotification({
      to: account.email,
      template: "mfa_changed",
      eventId: `enrolled-${staffAccountId}`,
    }).catch(() => null);
  }
  return codes;
}

export async function regenerateRecoveryCodes(staffAccountId: string) {
  const codes = createRecoveryCodes();
  const db = getDatabase();
  await db.transaction(async (tx) => {
    await tx
      .delete(staffMfaRecoveryCodes)
      .where(eq(staffMfaRecoveryCodes.staffAccountId, staffAccountId));
    await tx.insert(staffMfaRecoveryCodes).values(
      codes.map((code) => ({ staffAccountId, codeHash: hashSecret(normalizeRecoveryCode(code)) })),
    );
  });
  await audit({ staffAccountId, action: "staff_mfa_recovery_regenerated" });
  const [account] = await db
    .select({ email: staffAccounts.email })
    .from(staffAccounts)
    .where(eq(staffAccounts.id, staffAccountId))
    .limit(1);
  if (account?.email) {
    await deliverSecurityNotification({
      to: account.email,
      template: "mfa_changed",
      eventId: `recovery-${staffAccountId}-${Date.now()}`,
    }).catch(() => null);
  }
  return codes;
}
