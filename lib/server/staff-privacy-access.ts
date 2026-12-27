import { and, eq, gt, isNull } from "drizzle-orm";

import { ApiError } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  staffPrivacyAccessGrants,
  staffPrivacyAccessLogs,
} from "@/lib/server/db/schema";

const PRIVACY_GRANT_TTL_MS = 10 * 60 * 1_000;

export async function createStaffPrivacyGrant(input: {
  staffAccountId: string;
  targetUserId: string;
  reason: string;
  idempotencyKey: string;
  authenticatedAt: Date;
}) {
  const db = getDatabase();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(staffPrivacyAccessGrants)
      .where(eq(staffPrivacyAccessGrants.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing) {
      if (
        existing.staffAccountId !== input.staffAccountId ||
        existing.targetUserId !== input.targetUserId ||
        existing.reason !== input.reason
      ) {
        throw new ApiError(
          409,
          "privacy_grant_idempotency_conflict",
          "幂等键已用于其他隐私访问请求。",
        );
      }
      return existing;
    }

    const now = new Date();
    const [grant] = await tx
      .insert(staffPrivacyAccessGrants)
      .values({
        staffAccountId: input.staffAccountId,
        targetUserId: input.targetUserId,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
        // Legacy column: record the actual session authentication, not a new
        // password/MFA verification that did not take place for this grant.
        reauthenticatedAt: input.authenticatedAt,
        expiresAt: new Date(now.getTime() + PRIVACY_GRANT_TTL_MS),
      })
      .onConflictDoNothing({
        target: staffPrivacyAccessGrants.idempotencyKey,
      })
      .returning();
    if (!grant) {
      const [replayed] = await tx
        .select()
        .from(staffPrivacyAccessGrants)
        .where(
          eq(staffPrivacyAccessGrants.idempotencyKey, input.idempotencyKey),
        )
        .limit(1);
      if (
        replayed?.staffAccountId === input.staffAccountId &&
        replayed.targetUserId === input.targetUserId &&
        replayed.reason === input.reason
      ) {
        return replayed;
      }
      throw new ApiError(
        409,
        "privacy_grant_idempotency_conflict",
        "幂等键已用于其他隐私访问请求。",
      );
    }
    await tx.insert(staffPrivacyAccessLogs).values({
      grantId: grant.id,
      staffAccountId: input.staffAccountId,
      targetUserId: input.targetUserId,
      action: "grant",
      metadata: { reasonLength: input.reason.length },
    });
    return grant;
  });
}

export async function requireStaffPrivacyGrant(input: {
  grantId: string;
  staffAccountId: string;
  targetUserId: string;
}) {
  const [grant] = await getDatabase()
    .select()
    .from(staffPrivacyAccessGrants)
    .where(
      and(
        eq(staffPrivacyAccessGrants.id, input.grantId),
        eq(staffPrivacyAccessGrants.staffAccountId, input.staffAccountId),
        eq(staffPrivacyAccessGrants.targetUserId, input.targetUserId),
        isNull(staffPrivacyAccessGrants.revokedAt),
        gt(staffPrivacyAccessGrants.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!grant) {
    throw new ApiError(
      403,
      "privacy_grant_expired",
      "聊天访问授权不存在或已过期，请填写访问原因后重新申请。",
    );
  }
  return grant;
}

export async function recordStaffPrivacyAccess(input: {
  grantId: string;
  staffAccountId: string;
  targetUserId: string;
  conversationId?: string | null;
  action: "list" | "open" | "page";
  cursor?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}) {
  await getDatabase().insert(staffPrivacyAccessLogs).values({
    grantId: input.grantId,
    staffAccountId: input.staffAccountId,
    targetUserId: input.targetUserId,
    conversationId: input.conversationId ?? null,
    action: input.action,
    cursor: input.cursor ?? null,
    metadata: input.metadata ?? {},
  });
}
