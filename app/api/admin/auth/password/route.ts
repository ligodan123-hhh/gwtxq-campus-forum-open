import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { hashPassword, verifyPassword } from "@/lib/server/auth/password";
import { requireStaffSessionViewer } from "@/lib/server/auth/session";
import {
  createStaffMfaChallenge,
  getStaffMfaState,
} from "@/lib/server/auth/staff-mfa";
import { getDatabase } from "@/lib/server/db/client";
import { staffAccounts, staffSessions } from "@/lib/server/db/schema";

const schema = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: z
      .string()
      .min(12, "新密码至少需要 12 位。")
      .max(128)
      .regex(/[A-Za-z]/, "新密码需要包含字母。")
      .regex(/\d/, "新密码需要包含数字。"),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "两次输入的新密码不一致。",
  });

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireStaffSessionViewer();
    const input = schema.parse(await request.json());
    if (
      !(await verifyPassword(
        input.currentPassword,
        viewer.staffAccount.passwordHash,
      ))
    ) {
      throw new ApiError(401, "invalid_current_password", "当前密码不正确。");
    }
    if (input.currentPassword === input.newPassword) {
      throw new ApiError(422, "password_unchanged", "新密码不能与当前密码相同。");
    }

    const now = new Date();
    await getDatabase().transaction(async (tx) => {
      await tx
        .update(staffAccounts)
        .set({
          passwordHash: await hashPassword(input.newPassword),
          requiresPasswordReset: false,
          lastPasswordChangeAt: now,
          failedLoginCount: 0,
          lockedUntil: null,
          updatedAt: now,
        })
        .where(eq(staffAccounts.id, viewer.staffAccount.id));
      await tx
        .update(staffSessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(staffSessions.staffAccountId, viewer.staffAccount.id),
            ne(staffSessions.id, viewer.sessionId),
          ),
        );
    });
    const mfa = await getStaffMfaState(viewer.staffAccount.id);
    const challengeId = await createStaffMfaChallenge({
      staffAccountId: viewer.staffAccount.id,
      purpose: mfa.enrolled ? "login" : "enrollment",
    });
    return {
      ok: true,
      redirectTo: `/admin/mfa?challenge=${encodeURIComponent(challengeId)}&mode=${mfa.enrolled ? "verify" : "setup"}`,
    };
  });
}
