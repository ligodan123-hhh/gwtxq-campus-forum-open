import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { identityLabel } from "@/lib/identity-recognition";
import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  identityClaims,
  notifications,
  users,
  verificationAuditLogs,
  verificationRequests,
} from "@/lib/server/db/schema";
import { approveIdentity, revokeIdentity } from "@/lib/server/identity";
import {
  recordPlatformAudit,
  requirePlatformCapability,
} from "@/lib/server/management-authorization";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("grant"),
    type: z.enum(["student", "alumni", "staff"]),
    reason: z.string().trim().min(10).max(500),
    expiresAt: z.string().datetime().nullable().optional(),
  }),
  z.object({
    action: z.literal("revoke"),
    claimId: z.string().uuid(),
    reason: z.string().trim().min(10).max(500),
  }),
]);

const evidenceType = {
  student: "student_card",
  alumni: "alumni_record",
  staff: "staff_record",
} as const;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("platform.admin");
    const { id: userId } = await params;
    const input = schema.parse(await request.json());
    const db = getDatabase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) throw new ApiError(404, "not_found", "用户不存在。");

    if (input.action === "grant") {
      const [existing] = await db
        .select({ id: identityClaims.id })
        .from(identityClaims)
        .where(
          and(
            eq(identityClaims.userId, userId),
            eq(identityClaims.type, input.type),
            eq(identityClaims.status, "active"),
          ),
        )
        .limit(1);
      if (existing) {
        throw new ApiError(
          409,
          "identity_already_active",
          "该用户已经具有这项有效身份。",
        );
      }
      const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
      if (expiresAt && expiresAt <= new Date()) {
        throw new ApiError(
          400,
          "identity_expiry_invalid",
          "身份有效期必须晚于当前时间。",
        );
      }
      const [verification] = await db
        .insert(verificationRequests)
        .values({
          userId,
          type: input.type,
          method: "manual_document",
          evidenceType: evidenceType[input.type],
          campusEmail: user.email,
          college: "平台人工核验",
          year: "以审核记录为准",
          stage: "other",
          status: "pending",
          reviewNote: input.reason,
          reviewerStaffId: staff.staffAccount.id,
          submittedAt: new Date(),
        })
        .returning({ id: verificationRequests.id });
      if (!verification) {
        throw new ApiError(
          500,
          "identity_grant_failed",
          "身份事实创建失败。",
        );
      }
      await approveIdentity({
        userId,
        requestId: verification.id,
        type: input.type,
        method: "manual_document",
        reviewerStaffId: staff.staffAccount.id,
        reviewNote: input.reason,
        expiresAt,
      });
      await db.insert(verificationAuditLogs).values({
        requestId: verification.id,
        actorStaffId: staff.staffAccount.id,
        action: "admin_grant",
        note: input.reason,
      });
      await db
        .insert(notifications)
        .values({
          recipientId: userId,
          actorId: null,
          category: "system",
          eventKey: `identity:${verification.id}:admin_grant`,
          entityType: "verification",
          entityId: verification.id,
          title: `${identityLabel(input.type)}已确认`,
          body: `${input.reason} 该身份由校园同学圈核验，不代表学校官方认证。`,
        })
        .onConflictDoNothing();
      await recordPlatformAudit({
        actorId: staff.staffAccount.id,
        capability: "platform.admin",
        action: "identity.admin_grant",
        targetType: "user",
        targetId: userId,
        reason: input.reason,
        metadata: {
          identityType: input.type,
          verificationId: verification.id,
        },
      });
      return { granted: true, requestId: verification.id };
    }

    const [claim] = await db
      .select()
      .from(identityClaims)
      .where(
        and(
          eq(identityClaims.id, input.claimId),
          eq(identityClaims.userId, userId),
        ),
      )
      .limit(1);
    if (!claim) {
      throw new ApiError(404, "identity_not_found", "身份事实不存在。");
    }
    if (claim.status !== "active") {
      throw new ApiError(409, "identity_not_active", "这项身份已经失效。");
    }
    await revokeIdentity({
      userId,
      requestId: claim.requestId,
      actorStaffId: staff.staffAccount.id,
      reason: input.reason,
    });
    await db.insert(verificationAuditLogs).values({
      requestId: claim.requestId,
      actorStaffId: staff.staffAccount.id,
      action: "admin_revoke",
      note: input.reason,
    });
    await db
      .insert(notifications)
      .values({
        recipientId: userId,
        actorId: null,
        category: "system",
        eventKey: `identity:${claim.requestId}:admin_revoke`,
        entityType: "verification",
        entityId: claim.requestId,
        title: `${identityLabel(claim.type)}已撤销`,
        body: input.reason,
      })
      .onConflictDoNothing();
    await recordPlatformAudit({
      actorId: staff.staffAccount.id,
      capability: "platform.admin",
      action: "identity.admin_revoke",
      targetType: "user",
      targetId: userId,
      reason: input.reason,
      metadata: {
        identityType: claim.type,
        verificationId: claim.requestId,
      },
    });
    return { revoked: true, requestId: claim.requestId };
  });
}
