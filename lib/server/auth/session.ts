import { randomBytes } from "node:crypto";

import { and, eq, gt, isNull, notExists, or, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { ApiError } from "@/lib/server/api-response";
import { hashSecret } from "@/lib/server/auth/password";
import {
  getDatabase,
  withDatabaseReadRetry,
  type DatabaseTransaction,
} from "@/lib/server/db/client";
import {
  profiles,
  pushTokens,
  sessions,
  staffAccounts,
  staffSessions,
  users,
} from "@/lib/server/db/schema";
import {
  assertModerationCapability,
} from "@/lib/server/moderation-service";
import type { ModerationCapability } from "@/lib/moderation";
import { hasActiveOfficialDesignation } from "@/lib/server/official-accounts";
import { enforceCommunityMutationRateLimit } from "@/lib/server/rate-limit";

export const SESSION_COOKIE = "gdufs_session";
export const STAFF_SESSION_COOKIE = "gdufs_staff_session";
export type SessionAudience = "community" | "staff";
/** Native-app sessions live in the same table under their own audience so app
 * and web logins never evict one another. Tokens travel as Bearer credentials
 * instead of cookies and never touch the cookie jar. */
export type MobileSessionAudience = "mobile";
// Community and mobile sessions slide: any authenticated request refreshes the
// expiry to now + TTL, so an active user is never logged out by the clock alone.
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
// Refresh at most once per day per session to keep the write path cheap.
const SESSION_SLIDE_INTERVAL_MS = 24 * 60 * 60 * 1000;
// Initial password + MFA authentication remains valid for this session.
// Every protected request still checks expiry, revocation and account status.
// Staff sessions also slide: an active admin keeps a 30-day window instead of
// being logged out on a fixed 30th day. Login still requires password + MFA;
// daily work should not need to re-enter anything.
const STAFF_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const STAFF_IDLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const STAFF_SESSION_SLIDE_INTERVAL_MS = 24 * 60 * 60 * 1000;

// Secure-cookie policy: production-over-HTTPS is always Secure; local dev builds
// are never Secure; staging follows the real request transport (Secure via the
// HTTPS Cloudflare tunnel, non-Secure on the plain-HTTP LAN fallback).
const NON_SECURE_COOKIE_APP_ENVS = ["local", "local-test"];
async function requestArrivedOverHttps() {
  try {
    const proto = ((await headers()).get("x-forwarded-proto") ?? "").split(",")[0];
    return proto.trim().toLowerCase() === "https";
  } catch {
    return false;
  }
}
export async function sessionCookieUsesSecureTransport() {
  if (process.env.NODE_ENV !== "production") return false;
  const appEnv = process.env.APP_ENV ?? "";
  if (appEnv === "production") return true;
  if (appEnv === "staging") return await requestArrivedOverHttps();
  return !NON_SECURE_COOKIE_APP_ENVS.includes(appEnv);
}

async function lockSessionUser(
  transaction: DatabaseTransaction,
  userId: string,
  expectedPasswordHash?: string,
) {
  const [user] = await transaction.select({ passwordHash: users.passwordHash })
    .from(users).where(eq(users.id, userId)).for("update");
  // Recovery can replace the hash after a login has verified the old password.
  // Compare again under its user lock before issuing either audience's token.
  if (expectedPasswordHash !== undefined && user?.passwordHash !== expectedPasswordHash) {
    throw new ApiError(401, "invalid_credentials", "账号或密码不正确。");
  }
}

async function createSessionForAudience(
  userId: string,
  audience: SessionAudience,
  expectedPasswordHash?: string,
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(
    Date.now() +
      (audience === "staff" ? STAFF_SESSION_TTL_MS : SESSION_TTL_MS),
  );
  const database = getDatabase();
  const session = {
    userId,
    audience,
    tokenHash: hashSecret(token),
    expiresAt,
  };

  if (audience === "community") {
    await database.transaction(async (transaction) => {
      // Serialize logins for the same account against password-change races.
      // Web sessions coexist across browsers/devices: a new login no longer
      // evicts the previous one (owner decision 2026-11-27).
      await lockSessionUser(transaction, userId, expectedPasswordHash);
      await transaction.insert(sessions).values(session);
    });
  } else {
    await database.insert(sessions).values(session);
  }
  const cookieStore = await cookies();
  cookieStore.set(
    audience === "staff" ? STAFF_SESSION_COOKIE : SESSION_COOKIE,
    token,
    {
    httpOnly: true,
    secure: await sessionCookieUsesSecureTransport(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    },
  );
}

export async function createSession(userId: string, expectedPasswordHash?: string) {
  return createSessionForAudience(userId, "community", expectedPasswordHash);
}

/**
 * Issues a mobile session and returns the raw bearer token. Deliberately does
 * not write a cookie: the native client persists the token in secure storage.
 * Mobile sessions coexist with a web session for the same user.
 */
export async function createMobileSession(userId: string, expectedPasswordHash: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await getDatabase().transaction(async transaction => {
    await lockSessionUser(transaction, userId, expectedPasswordHash);
    await transaction.insert(sessions).values({
      userId,
      audience: "mobile",
      tokenHash: hashSecret(token),
      expiresAt,
    });
  });
  return { token, expiresAt };
}

/** Revoke a mobile session and its device tokens together, serialized against registration. */
export async function clearMobileSession(token: string, pushToken?: string) {
  if (!token) return;
  await getDatabase().transaction(async transaction => {
    // Expired sessions can also be cleaned up; this lock is shared with push registration.
    const [session] = await transaction.select({ id: sessions.id, userId: sessions.userId })
      .from(sessions).where(and(eq(sessions.tokenHash, hashSecret(token)), eq(sessions.audience, "mobile"))).for("update");
    if (!session) return;
    await transaction.delete(pushTokens).where(and(eq(pushTokens.userId, session.userId),
      or(eq(pushTokens.deviceId, session.id), pushToken ? and(eq(pushTokens.token, pushToken),
        // A supplied legacy token may be cleaned up, but cannot remove another live device binding.
        notExists(transaction.select({ id: sessions.id }).from(sessions).where(sql`${sessions.id}::text = ${pushTokens.deviceId}`))) : undefined)));
    await transaction.delete(sessions).where(eq(sessions.id, session.id));
  });
}

/**
 * Sliding renewal: refresh a community/mobile session expiry to now + TTL when
 * it is within one refresh interval of expiring. Returns the new expiry, or null
 * when no write was needed. Keeps active users signed in without a per-request
 * database write.
 */
async function slideSessionExpiry(sessionId: string, expiresAt: Date) {
  const now = Date.now();
  if (expiresAt.getTime() - now > SESSION_TTL_MS - SESSION_SLIDE_INTERVAL_MS) return null;
  const next = new Date(now + SESSION_TTL_MS);
  await getDatabase().update(sessions).set({ expiresAt: next }).where(eq(sessions.id, sessionId));
  return next;
}

/** Resolves the viewer for a mobile bearer token. */
export async function getMobileSessionViewer(token: string) {
  if (!token) return null;
  const [row] = await withDatabaseReadRetry(() =>
    getDatabase()
      .select({
        user: users,
        profile: profiles,
        sessionId: sessions.id,
        audience: sessions.audience,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, hashSecret(token)),
          eq(sessions.audience, "mobile"),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1),
  );
  if (!row) return null;
  const slid = await slideSessionExpiry(row.sessionId, row.expiresAt);
  return withOfficialAccount(slid ? { ...row, expiresAt: slid } : row);
}

/**
 * 官方账号与普通账号共用同一套会话；这里只多带一个 `officialAccount` 标记，
 * 用于「校园功能豁免（建圈 / 报名活动 / 不限流作者）」与「不显示未认证标签」。
 */
async function withOfficialAccount<T extends { user: { id: string } }>(row: T) {
  return { ...row, officialAccount: await hasActiveOfficialDesignation(row.user.id) };
}

/** Extracts a bearer token from an Authorization header value. */
export function parseBearerToken(authorization: string | null | undefined) {
  if (!authorization) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  return match?.[1]?.trim() || null;
}

export async function createStaffSession(
  userId: string,
  options: { mfaVerifiedAt?: Date | null } = {},
) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + STAFF_SESSION_TTL_MS);
  const idleExpiresAt = new Date(Date.now() + STAFF_IDLE_TTL_MS);
  await getDatabase().insert(staffSessions).values({
    staffAccountId: userId,
    tokenHash: hashSecret(token),
    expiresAt,
    idleExpiresAt,
    mfaVerifiedAt: options.mfaVerifiedAt ?? null,
  });
  (await cookies()).set(STAFF_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: await sessionCookieUsesSecureTransport(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

async function clearSessionForAudience(audience: SessionAudience) {
  const cookieStore = await cookies();
  const cookieName =
    audience === "staff" ? STAFF_SESSION_COOKIE : SESSION_COOKIE;
  const token = cookieStore.get(cookieName)?.value;
  if (token)
    await getDatabase()
      .delete(sessions)
      .where(
        and(
          eq(sessions.tokenHash, hashSecret(token)),
          eq(sessions.audience, audience),
        ),
      );
  cookieStore.delete(cookieName);
}

export async function clearSession() {
  return clearSessionForAudience("community");
}

export async function clearStaffSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(STAFF_SESSION_COOKIE)?.value;
  if (token)
    await getDatabase()
      .update(staffSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(staffSessions.tokenHash, hashSecret(token)),
          isNull(staffSessions.revokedAt),
        ),
      );
  cookieStore.delete(STAFF_SESSION_COOKIE);
}

async function getSessionViewerForAudience(audience: SessionAudience) {
  const cookieName =
    audience === "staff" ? STAFF_SESSION_COOKIE : SESSION_COOKIE;
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const [row] = await withDatabaseReadRetry(() =>
    getDatabase()
      .select({
        user: users,
        profile: profiles,
        sessionId: sessions.id,
        audience: sessions.audience,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(
        staffAccounts,
        or(
          eq(staffAccounts.legacyUserId, users.id),
          eq(staffAccounts.email, users.email),
        ),
      )
      .where(
        and(
          eq(sessions.tokenHash, hashSecret(token)),
          eq(sessions.audience, audience),
          gt(sessions.expiresAt, new Date()),
          isNull(staffAccounts.id),
        ),
      )
      .limit(1),
  );
  if (!row) return null;
  if (audience === "community") {
    const slid = await slideSessionExpiry(row.sessionId, row.expiresAt);
    if (slid) {
      // Keep the persistent cookie in step with the slid server expiry.
      (await cookies()).set(SESSION_COOKIE, token, {
        httpOnly: true,
        secure: await sessionCookieUsesSecureTransport(),
        sameSite: "lax",
        path: "/",
        expires: slid,
      });
      return withOfficialAccount({ ...row, expiresAt: slid });
    }
  }
  return withOfficialAccount(row);
}

/**
 * Resolves the community viewer for the current request.
 *
 * Reads the web cookie first; when absent, falls back to a mobile bearer token.
 * Because every route guard funnels through here, the native app can call any
 * existing endpoint without a per-route change, and browser requests keep the
 * exact same cookie-only behaviour they had before.
 */
export const getSessionViewer = cache(async () => {
  const cookieViewer = await getSessionViewerForAudience("community");
  if (cookieViewer) return cookieViewer;
  const bearer = await bearerTokenFromRequest();
  if (!bearer) return null;
  return getMobileSessionViewer(bearer);
});

/** Reads a bearer token from the incoming request headers, if present. */
async function bearerTokenFromRequest() {
  try {
    return parseBearerToken((await headers()).get("authorization"));
  } catch {
    return null;
  }
}

export async function getStaffSessionViewer() {
  const token = (await cookies()).get(STAFF_SESSION_COOKIE)?.value;
  if (!token) return null;
  const now = new Date();
  const [row] = await withDatabaseReadRetry(() =>
    getDatabase()
      .select({
        staffAccount: staffAccounts,
        sessionId: staffSessions.id,
        expiresAt: staffSessions.expiresAt,
        idleExpiresAt: staffSessions.idleExpiresAt,
        mfaVerifiedAt: staffSessions.mfaVerifiedAt,
      })
      .from(staffSessions)
      .innerJoin(
        staffAccounts,
        eq(staffAccounts.id, staffSessions.staffAccountId),
      )
      .where(
        and(
          eq(staffSessions.tokenHash, hashSecret(token)),
          isNull(staffSessions.revokedAt),
          gt(staffSessions.expiresAt, now),
          gt(staffSessions.idleExpiresAt, now),
          eq(staffAccounts.status, "active"),
        ),
      )
      .limit(1),
  );
  if (!row) return null;

  const slidExpiresAt =
    row.expiresAt.getTime() - now.getTime() <=
    STAFF_SESSION_TTL_MS - STAFF_SESSION_SLIDE_INTERVAL_MS
      ? new Date(now.getTime() + STAFF_SESSION_TTL_MS)
      : row.expiresAt;
  const idleExpiresAt = new Date(
    Math.min(slidExpiresAt.getTime(), now.getTime() + STAFF_IDLE_TTL_MS),
  );
  await getDatabase()
    .update(staffSessions)
    .set(
      slidExpiresAt === row.expiresAt
        ? { lastSeenAt: now, idleExpiresAt }
        : { lastSeenAt: now, idleExpiresAt, expiresAt: slidExpiresAt },
    )
    .where(eq(staffSessions.id, row.sessionId));

  if (slidExpiresAt !== row.expiresAt) {
    (await cookies()).set(STAFF_SESSION_COOKIE, token, {
      httpOnly: true,
      secure: await sessionCookieUsesSecureTransport(),
      sameSite: "lax",
      path: "/",
      expires: slidExpiresAt,
    });
  }

  return {
    staffAccount: row.staffAccount,
    user: {
      id: row.staffAccount.id,
      email: row.staffAccount.email,
      handle: row.staffAccount.email.split("@")[0],
      emailVerified: true,
      campusEmailVerified: false,
      campusAccessStatus: "unverified" as const,
      requiresPasswordReset: row.staffAccount.requiresPasswordReset,
    },
    profile: {
      nickname: row.staffAccount.displayName,
      initials: row.staffAccount.displayName.slice(0, 1),
    },
    sessionId: row.sessionId,
    audience: "staff" as const,
    expiresAt: slidExpiresAt,
    idleExpiresAt,
    mfaVerifiedAt: row.mfaVerifiedAt,
  };
}

export async function requireViewer() {
  const viewer = await getSessionViewer();
  if (!viewer?.user || !viewer.profile) {
    throw new ApiError(401, "unauthorized", "请先登录。");
  }
  return viewer;
}

/**
 * Dual-surface aliases. `getSessionViewer` already resolves both a web cookie
 * and an app bearer token, so these exist purely to make the intent explicit at
 * call sites that deliberately serve both surfaces.
 */
export async function getAnySessionViewer() {
  return getSessionViewer();
}

export async function requireAnyViewer() {
  return requireViewer();
}

export async function requireAnyVerifiedAccount() {
  const viewer = await requireViewer();
  if (!viewer.user.emailVerified) {
    throw new ApiError(403, "email_verification_required", "请先完成账号邮箱验证。");
  }
  return viewer;
}

/**
 * SSR-page gate: anonymous visitors land on login (with a safe return path)
 * and unverified accounts on verification, instead of throwing into the error
 * boundary. API routes keep using the throwing `require*` helpers.
 */
export async function requireVerifiedAccountOrRedirect(returnPath: string) {
  const viewer = await getSessionViewer();
  if (!viewer?.user || !viewer.profile) {
    redirect(`/login?from=${encodeURIComponent(returnPath)}`);
  }
  if (!viewer.user.emailVerified) redirect("/settings/verification");
  return viewer;
}

export async function requireStaffSessionViewer() {
  const viewer = await getStaffSessionViewer();
  if (!viewer) {
    throw new ApiError(
      401,
      "staff_unauthorized",
      "请先登录平台后台。",
    );
  }
  return viewer;
}

export async function requireVerifiedAccount() {
  const viewer = await requireViewer();
  if (!viewer.user.emailVerified) {
    throw new ApiError(403, "email_verification_required", "请先完成账号邮箱验证。");
  }
  return viewer;
}

/**
 * Backwards-compatible name for existing route handlers. Campus identity is a
 * public trust signal; ordinary community access only needs a verified account.
 *
 * Accepts either a web cookie or an app bearer token so that every route built
 * on this guard automatically serves the native client without further changes.
 */
export async function requireCampusMember() {
  return requireAnyVerifiedAccount();
}

export async function requireCommunityMutation(
  capability: ModerationCapability,
) {
  const viewer = await requireAnyVerifiedAccount();
  if (viewer.user.lifecycleStatus === "pending_deletion") {
    throw new ApiError(
      403,
      "account_pending_deletion",
      "账号正在注销冷静期内，请先在账号与安全中取消注销后再操作。",
    );
  }
  if (viewer.user.lifecycleStatus === "deleted") {
    throw new ApiError(403, "account_deleted", "该账号已完成注销。" );
  }
  await assertModerationCapability(viewer.user.id, capability);
  await enforceCommunityMutationRateLimit(viewer.user.id, capability);
  return viewer;
}
