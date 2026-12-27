import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { hashPassword } from "@/lib/server/auth/password";
import { getDatabase } from "@/lib/server/db/client";
import {
  platformAuditLogs,
  staffAccounts,
  staffMfaChallenges,
  staffMfaCredentials,
  staffMfaRecoveryCodes,
  staffSessions,
  users,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const passwordSchema = z
  .string()
  .min(12)
  .max(256)
  .regex(/[A-Za-z]/, "密码需要包含字母")
  .regex(/\d/, "密码需要包含数字");

const operationSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    email: z.string().trim().toLowerCase().email().max(254),
    displayName: z.string().trim().min(2).max(40),
    role: z.enum(["owner", "reviewer"]),
    temporaryPassword: passwordSchema,
    reason: z.string().trim().min(10).max(500),
    idempotencyKey: z.string().min(8).max(120),
  }),
  z.object({
    action: z.literal("update"),
    id: z.string().uuid(),
    displayName: z.string().trim().min(2).max(40).optional(),
    role: z.enum(["owner", "reviewer"]).optional(),
    status: z.enum(["active", "disabled", "pending_activation"]).optional(),
    temporaryPassword: passwordSchema.optional(),
    resetMfa: z.boolean().optional(),
    revokeSessions: z.boolean().optional(),
    reason: z.string().trim().min(10).max(500),
    idempotencyKey: z.string().min(8).max(120),
  }),
]);

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("platform.admin");
    const rows = await getDatabase()
      .select({
        id: staffAccounts.id,
        email: staffAccounts.email,
        displayName: staffAccounts.displayName,
        role: staffAccounts.role,
        status: staffAccounts.status,
        requiresPasswordReset: staffAccounts.requiresPasswordReset,
        lockedUntil: staffAccounts.lockedUntil,
        lastLoginAt: staffAccounts.lastLoginAt,
        createdAt: staffAccounts.createdAt,
        updatedAt: staffAccounts.updatedAt,
      })
      .from(staffAccounts)
      .orderBy(desc(staffAccounts.createdAt));
    return rows.map((item) => ({
      ...item,
      lockedUntil: item.lockedUntil?.toISOString() ?? null,
      lastLoginAt: item.lastLoginAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requirePlatformCapability("platform.admin");
    const input = operationSchema.parse(await request.json());
    const db = getDatabase();
    const passwordHash = input.temporaryPassword
      ? await hashPassword(input.temporaryPassword)
      : undefined;

    return db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('staff_accounts_owner_guard'))`,
      );
      const [replay] = await tx
        .select({ targetId: platformAuditLogs.targetId })
        .from(platformAuditLogs)
        .where(
          and(
            eq(platformAuditLogs.actorStaffId, actor.staffAccount.id),
            eq(platformAuditLogs.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);
      if (replay) return { id: replay.targetId, replayed: true };

      if (input.action === "create") {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`account-email:${input.email}`}))`,
        );
        const [existing, communityUser] = await Promise.all([
          tx
            .select({ id: staffAccounts.id })
            .from(staffAccounts)
            .where(eq(staffAccounts.email, input.email))
            .limit(1)
            .then((rows) => rows[0]),
          tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, input.email))
            .limit(1)
            .then((rows) => rows[0]),
        ]);
        if (existing || communityUser) {
          throw new ApiError(
            409,
            "staff_email_exists",
            "该邮箱已绑定社区账号或后台账号，请使用独立邮箱。",
          );
        }
        const [created] = await tx
          .insert(staffAccounts)
          .values({
            email: input.email,
            displayName: input.displayName,
            passwordHash: passwordHash!,
            role: input.role,
            status: "active",
            requiresPasswordReset: true,
            createdByStaffId: actor.staffAccount.id,
          })
          .returning({ id: staffAccounts.id });
        if (!created) {
          throw new ApiError(409, "staff_create_conflict", "后台账号创建冲突。");
        }
        await tx.insert(platformAuditLogs).values({
          actorStaffId: actor.staffAccount.id,
          capability: "platform.admin",
          action: "staff_account.created",
          targetType: "staff_account",
          targetId: created.id,
          idempotencyKey: input.idempotencyKey,
          reason: input.reason,
          metadata: { role: input.role, email: input.email },
        });
        return { id: created.id, replayed: false };
      }

      const [target] = await tx
        .select()
        .from(staffAccounts)
        .where(eq(staffAccounts.id, input.id))
        .limit(1);
      if (!target) {
        throw new ApiError(404, "staff_not_found", "后台账号不存在。");
      }
      const removesActiveOwner =
        target.role === "owner" &&
        target.status === "active" &&
        (input.role === "reviewer" ||
          (input.status && input.status !== "active"));
      if (removesActiveOwner) {
        const [{ total }] = await tx
          .select({ total: count() })
          .from(staffAccounts)
          .where(
            and(
              eq(staffAccounts.role, "owner"),
              eq(staffAccounts.status, "active"),
            ),
          );
        if (Number(total) <= 1) {
          throw new ApiError(
            409,
            "last_owner_protected",
            "最后一个有效创始人账号不能停用或降级。",
          );
        }
      }
      if (input.resetMfa && target.role === "owner" && target.status === "active") {
        const [{ total }] = await tx
          .select({ total: count() })
          .from(staffAccounts)
          .where(and(eq(staffAccounts.role, "owner"), eq(staffAccounts.status, "active")));
        if (Number(total) <= 1) {
          throw new ApiError(
            409,
            "last_owner_mfa_protected",
            "最后一个有效创始人的 MFA 不能由后台重置，请使用恢复码。",
          );
        }
      }

      const now = new Date();
      await tx
        .update(staffAccounts)
        .set({
          displayName: input.displayName,
          role: input.role,
          status: input.status,
          passwordHash,
          requiresPasswordReset: passwordHash
            ? true
            : target.requiresPasswordReset,
          lastPasswordChangeAt: passwordHash
            ? now
            : target.lastPasswordChangeAt,
          disabledAt:
            input.status === undefined
              ? target.disabledAt
              : input.status === "disabled"
                ? now
                : null,
          disabledReason:
            input.status === undefined
              ? target.disabledReason
              : input.status === "disabled"
                ? input.reason
                : "",
          failedLoginCount: input.status === "active" ? 0 : target.failedLoginCount,
          lockedUntil: input.status === "active" ? null : target.lockedUntil,
          updatedAt: now,
        })
        .where(eq(staffAccounts.id, target.id));

      if (input.status === "disabled" || passwordHash) {
        await tx
          .update(staffSessions)
          .set({ revokedAt: now })
          .where(eq(staffSessions.staffAccountId, target.id));
      }
      if (input.revokeSessions && target.id !== actor.staffAccount.id) {
        await tx
          .update(staffSessions)
          .set({ revokedAt: now })
          .where(
            and(
              eq(staffSessions.staffAccountId, target.id),
              isNull(staffSessions.revokedAt),
            ),
          );
      }
      if (input.resetMfa) {
        await tx
          .delete(staffMfaChallenges)
          .where(eq(staffMfaChallenges.staffAccountId, target.id));
        await tx
          .delete(staffMfaRecoveryCodes)
          .where(eq(staffMfaRecoveryCodes.staffAccountId, target.id));
        await tx
          .delete(staffMfaCredentials)
          .where(eq(staffMfaCredentials.staffAccountId, target.id));
        await tx
          .update(staffSessions)
          .set({ revokedAt: now })
          .where(eq(staffSessions.staffAccountId, target.id));
      }
      await tx.insert(platformAuditLogs).values({
        actorStaffId: actor.staffAccount.id,
        capability: "platform.admin",
        action: "staff_account.updated",
        targetType: "staff_account",
        targetId: target.id,
        idempotencyKey: input.idempotencyKey,
        reason: input.reason,
        metadata: {
          role: input.role ?? target.role,
          status: input.status ?? target.status,
          passwordReset: Boolean(passwordHash),
          mfaReset: Boolean(input.resetMfa),
          sessionsRevoked: Boolean(input.revokeSessions),
        },
      });
      return { id: target.id, replayed: false };
    });
  });
}
