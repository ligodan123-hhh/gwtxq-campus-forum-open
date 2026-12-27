import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { CHSI_INSTITUTION } from "@/lib/server/chsi-credential";
import { getDatabase } from "@/lib/server/db/client";
import {
  chsiVerificationCredentials,
  identityClaims,
  notifications,
  organizations,
  profiles,
  users,
  verificationAuditLogs,
  verificationEvidence,
  verificationRequests,
} from "@/lib/server/db/schema";
import { approveIdentity, revokeIdentity } from "@/lib/server/identity";
import { identityLabel, isEntityIdentityType } from "@/lib/identity-recognition";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const schema = z.object({
  action: z.enum(["approve", "needs_changes", "reject", "revoke"]),
  note: z.string().trim().max(500).default(""),
  expiresAt: z.string().datetime().nullable().optional(),
  checklist: z.object({
    reportValid: z.boolean(),
    institutionMatches: z.boolean(),
    activeEnrollment: z.boolean(),
  }).optional(),
  replaceExistingClaim: z.boolean().default(false),
  reasonCode: z.string().trim().max(80).optional(),
  verificationResult: z
    .enum(["VALID", "INVALID", "EXPIRED", "MISMATCH", "UNAVAILABLE", "NEEDS_REVIEW"])
    .optional(),
});

const idSchema = z.string().uuid();

/** Reject malformed ids before they reach a uuid column, which would otherwise surface as a 500. */
function parseRequestId(raw: string) {
  const parsed = idSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(400, "invalid_verification_id", "认证申请编号格式不正确。");
  }
  return parsed.data;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    await requirePlatformCapability("verification.review");
    const id = parseRequestId((await params).id);
    const db = getDatabase();
    const [row] = await db
      .select({ request: verificationRequests, profile: profiles, user: users, organization: organizations })
      .from(verificationRequests)
      .innerJoin(profiles, eq(profiles.userId, verificationRequests.userId))
      .innerJoin(users, eq(users.id, verificationRequests.userId))
      .leftJoin(organizations, eq(organizations.id, verificationRequests.organizationId))
      .where(eq(verificationRequests.id, id))
      .limit(1);
    if (!row) throw new ApiError(404, "not_found", "认证申请不存在。");
    const [evidence, audit, credentialRows] = await Promise.all([
      db.select().from(verificationEvidence).where(eq(verificationEvidence.requestId, id)).orderBy(verificationEvidence.position),
      db.select().from(verificationAuditLogs).where(eq(verificationAuditLogs.requestId, id)).orderBy(desc(verificationAuditLogs.createdAt)),
      db.select({
        status: chsiVerificationCredentials.credentialStatus,
        expiresAt: chsiVerificationCredentials.expiresAt,
        available: chsiVerificationCredentials.encryptedCredential,
        revealedAt: chsiVerificationCredentials.revealedAt,
      }).from(chsiVerificationCredentials).where(eq(chsiVerificationCredentials.requestId, id)).limit(1),
    ]);
    const credential = credentialRows[0];
    return {
      ...row.request,
      organization: row.organization ? { id: row.organization.id, name: row.organization.name, slug: row.organization.slug } : null,
      applicant: { id: row.user.id, handle: row.user.handle, nickname: row.profile.nickname, emailVerified: row.user.emailVerified },
      evidence,
      audit,
      credential: credential ? {
        status: credential.status,
        duplicateReview: credential.status === "duplicate_review",
        expiresAt: credential.expiresAt,
        available: Boolean(credential.available),
        revealedAt: credential.revealedAt,
      } : null,
    };
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const id = parseRequestId((await params).id);
    const input = schema.parse(await request.json());
    const staff = await requirePlatformCapability(input.action === "revoke" ? "platform.admin" : "verification.review");
    if (input.action !== "approve" && !input.note) {
      throw new ApiError(400, "review_note_required", "请填写处理说明。");
    }
    const db = getDatabase();
    const [item] = await db.select().from(verificationRequests).where(eq(verificationRequests.id, id)).limit(1);
    if (!item) throw new ApiError(404, "not_found", "认证申请不存在。");
    const isChsi = item.method === "chsi_manual";
    if (input.action === "revoke" ? item.status !== "approved" : item.status !== "pending") {
      throw new ApiError(409, "invalid_status", "当前申请不能执行该操作。");
    }
    if (isChsi && input.action === "approve") {
      if (input.verificationResult !== "VALID") {
        throw new ApiError(400, "chsi_result_invalid", "只有核验结果为有效时才能通过。");
      }
      if (!input.checklist?.reportValid || !input.checklist.institutionMatches || !input.checklist.activeEnrollment) {
        throw new ApiError(400, "chsi_checklist_incomplete", "请完成报告有效、学校匹配和当前在校三项核验。");
      }
      if (item.institution !== CHSI_INSTITUTION) {
        throw new ApiError(409, "institution_mismatch", "认证学校配置不匹配。");
      }
    }
    if (isChsi && input.verificationResult === "UNAVAILABLE" && ["approve", "reject", "needs_changes"].includes(input.action)) {
      throw new ApiError(409, "chsi_provider_unavailable", "第三方服务暂时不可用，请稍后重试核验，不要据此处理用户申请。");
    }
    if (isChsi && input.action === "reject" && !["INVALID", "EXPIRED", "MISMATCH"].includes(input.verificationResult ?? "")) {
      throw new ApiError(400, "chsi_reject_result_invalid", "无效、过期或信息不匹配的报告才能直接拒绝。");
    }
    if (isChsi && input.action === "needs_changes" && !["INVALID", "EXPIRED", "MISMATCH"].includes(input.verificationResult ?? "")) {
      throw new ApiError(400, "chsi_resubmit_result_invalid", "无效、过期或信息不匹配时才能要求重新提交。");
    }
    const expiresAt = isChsi && input.action === "approve"
      ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1_000)
      : input.expiresAt ? new Date(input.expiresAt) : null;
    if (input.action === "approve" && expiresAt && expiresAt <= new Date()) {
      throw new ApiError(400, "verification_expiry_invalid", "认证有效期必须晚于当前时间。");
    }
    const nextStatus = input.action === "approve" ? "approved" : input.action === "needs_changes" ? "needs_changes" : input.action === "reject" ? "rejected" : "revoked";

    if (input.action === "approve") {
      if (isChsi) {
        const [credential] = await db.select({ fingerprint: chsiVerificationCredentials.fingerprint }).from(chsiVerificationCredentials).where(eq(chsiVerificationCredentials.requestId, id)).limit(1);
        if (!credential) throw new ApiError(410, "chsi_credential_missing", "临时核验凭证不存在。");
        const [existing] = await db
          .select({ requestId: verificationRequests.id, userId: identityClaims.userId })
          .from(chsiVerificationCredentials)
          .innerJoin(verificationRequests, eq(verificationRequests.id, chsiVerificationCredentials.requestId))
          .innerJoin(identityClaims, eq(identityClaims.requestId, verificationRequests.id))
          .where(and(
            eq(chsiVerificationCredentials.fingerprint, credential.fingerprint),
            eq(identityClaims.type, "student"),
            eq(identityClaims.status, "active"),
            ne(verificationRequests.id, id),
          )).limit(1);
        if (existing && !input.replaceExistingClaim) {
          throw new ApiError(409, "duplicate_student_claim_requires_transfer", "该报告已有有效认证。确认旧账号迁移后再继续，并填写处理原因。");
        }
        if (existing) {
          if (!existing.userId) throw new ApiError(409, "invalid_existing_claim", "旧认证主体状态异常。");
          if (input.note.length < 10) throw new ApiError(400, "transfer_reason_required", "身份迁移原因至少 10 个字。");
          await revokeIdentity({ userId: existing.userId, requestId: existing.requestId, actorStaffId: staff.staffAccount.id, reason: `学信网报告认证迁移：${input.note}` });
        }
      }
      await approveIdentity({
        userId: item.userId,
        requestId: id,
        type: item.type,
        organizationId: item.organizationId,
        method: item.method,
        reviewerStaffId: staff.staffAccount.id,
        reviewNote: input.note,
        expiresAt,
      });
    } else if (input.action === "revoke") {
      await revokeIdentity({ userId: item.userId, requestId: id, actorStaffId: staff.staffAccount.id, reason: input.note });
    } else {
      const now = new Date();
      await db.transaction(async (tx) => {
        await tx.update(verificationRequests).set({
          status: nextStatus,
          reviewNote: `${input.reasonCode ? `[${input.reasonCode}] ` : ""}${input.note}`,
          reviewerId: null,
          reviewerStaffId: staff.staffAccount.id,
          decidedAt: input.action === "needs_changes" ? null : now,
          updatedAt: now,
        }).where(eq(verificationRequests.id, id));
        if (isEntityIdentityType(item.type) && item.organizationId && input.action === "reject") {
          await tx.update(organizations).set({ status: "revoked", updatedAt: now }).where(eq(organizations.id, item.organizationId));
        }
        if (!item.organizationId) {
          await tx.update(users).set({ campusAccessStatus: nextStatus, updatedAt: now }).where(and(eq(users.id, item.userId), ne(users.campusAccessStatus, "approved")));
        }
      });
    }

    await db.insert(verificationAuditLogs).values({ requestId: id, actorStaffId: staff.staffAccount.id, action: input.action, note: `${input.reasonCode ? `[${input.reasonCode}] ` : ""}${input.note}` });
    if (isChsi && ["approve", "reject", "needs_changes"].includes(input.action)) {
      const now = new Date();
      await db.update(chsiVerificationCredentials).set({
        encryptedCredential: null,
        iv: null,
        authTag: null,
        credentialStatus: "cleared",
        clearAfter: now,
        updatedAt: now,
      }).where(eq(chsiVerificationCredentials.requestId, id));
    }
    const subject =
      item.type === "student"
        ? "广外在校生认证"
        : identityLabel(item.type).replace("已认证", "认证");
    await db.insert(notifications).values({
      recipientId: item.userId,
      actorId: null,
      category: "system",
      eventKey: `verification:${id}:${input.action}`,
      entityType: "verification",
      entityId: id,
      title: input.action === "approve" ? `${subject}已通过` : input.action === "needs_changes" ? `${subject}需要补充材料` : input.action === "reject" ? `${subject}未通过` : `${subject}已撤销`,
      body: input.action === "approve" ? `${input.note ? `${input.note} ` : ""}认证由校园同学圈核验，不代表学校官方认证。` : input.note || "请在身份认证页面查看处理说明。",
    }).onConflictDoNothing();
    return { id, status: nextStatus, expiresAt };
  });
}
