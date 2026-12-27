import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { withApi, ApiError } from "@/lib/server/api-response";
import { hashSecret } from "@/lib/server/auth/password";
import { requireVerifiedAccount } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  notifications,
  users,
  verificationAuditLogs,
  verificationCodes,
  verificationRequests,
} from "@/lib/server/db/schema";
import { isCampusEmail } from "@/lib/server/identity";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  code: z.string().regex(/^\d{6}$/),
  type: z.enum(["student", "alumni", "staff"]).default("student"),
});

const evidenceTypeByIdentity = {
  student: "student_card",
  alumni: "alumni_record",
  staff: "staff_record",
} as const;

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireVerifiedAccount();
    const input = schema.parse(await request.json());
    if (!isCampusEmail(input.email)) {
      throw new ApiError(422, "unsupported_campus_email", "不支持该校园邮箱。");
    }
    await Promise.all([
      enforceRateLimit({
        key: `campus-email-verify:user:${viewer.user.id}`,
        limit: 10,
        windowMs: 15 * 60 * 1000,
      }),
      enforceRateLimit({
        key: `campus-email-verify:ip:${requestIp(request)}`,
        limit: 30,
        windowMs: 15 * 60 * 1000,
      }),
    ]);

    const db = getDatabase();
    const [record] = await db
      .select()
      .from(verificationCodes)
      .where(
        and(
          eq(verificationCodes.userId, viewer.user.id),
          eq(verificationCodes.kind, "campus_email"),
          eq(verificationCodes.target, input.email),
          isNull(verificationCodes.usedAt),
        ),
      )
      .orderBy(desc(verificationCodes.createdAt))
      .limit(1);
    if (
      !record ||
      record.expiresAt.getTime() < Date.now() ||
      record.codeHash !== hashSecret(input.code)
    ) {
      throw new ApiError(400, "invalid_code", "验证码不正确或已过期。");
    }

    const [open] = await db
      .select({ id: verificationRequests.id })
      .from(verificationRequests)
      .where(
        and(
          eq(verificationRequests.userId, viewer.user.id),
          eq(verificationRequests.type, input.type),
          inArray(verificationRequests.status, [
            "draft",
            "pending",
            "needs_changes",
          ]),
        ),
      )
      .limit(1);
    if (open) {
      throw new ApiError(
        409,
        "verification_pending",
        "该身份已有申请正在审核，可在原申请中补充材料。",
      );
    }

    const [created] = await db.transaction(async (tx) => {
      await tx
        .update(verificationCodes)
        .set({ usedAt: new Date() })
        .where(eq(verificationCodes.id, record.id));
      const rows = await tx
        .insert(verificationRequests)
        .values({
          userId: viewer.user.id,
          type: input.type,
          method: "campus_email",
          evidenceType: evidenceTypeByIdentity[input.type],
          campusEmail: input.email,
          college: "",
          year: "",
          stage: input.type === "student" ? "undergraduate" : "other",
          status: "pending",
          submittedAt: new Date(),
        })
        .returning();
      if (rows[0]) {
        await tx.insert(verificationAuditLogs).values({
          requestId: rows[0].id,
          actorId: viewer.user.id,
          action: "campus_email_verified",
        });
      }
      await tx
        .update(users)
        .set({
          campusEmailVerified: true,
          ...(viewer.user.campusAccessStatus === "approved"
            ? {}
            : { campusAccessStatus: "pending" as const }),
          updatedAt: new Date(),
        })
        .where(eq(users.id, viewer.user.id));
      return rows;
    });
    if (!created) {
      throw new ApiError(500, "verification_failed", "校园邮箱认证失败。");
    }
    await db
      .insert(notifications)
      .values({
        recipientId: viewer.user.id,
        actorId: viewer.user.id,
        category: "system",
        eventKey: `verification:${created.id}:campus_email`,
        entityType: "verification",
        entityId: created.id,
        title: "校园邮箱已验证",
        body: "邮箱将作为身份申请的辅助证据，申请仍需平台复核，必要时会请你补充脱敏材料。",
      })
      .onConflictDoNothing();
    return { verified: true, status: "pending", method: "campus_email" };
  });
}
