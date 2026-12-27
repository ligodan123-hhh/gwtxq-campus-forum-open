import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  verificationAuditLogs,
  verificationEvidence,
  verificationRequests,
  users,
} from "@/lib/server/db/schema";
import {
  assertMediaOwnedAndReady,
  cleanupUnreferencedMedia,
} from "@/lib/server/media-lifecycle";

const identityTypes = ["student", "alumni", "staff", "organization", "institution", "campus_service"] as const;
const evidenceTypes = [
  "student_card",
  "academic_portal",
  "course_schedule",
  "alumni_record",
  "staff_record",
  "organization_authorization",
  "institution_authorization",
  "campus_service_qualification",
] as const;

const allowedEvidence = {
  student: new Set(["student_card", "academic_portal", "course_schedule"]),
  alumni: new Set(["alumni_record"]),
  staff: new Set(["staff_record"]),
  organization: new Set(["organization_authorization"]),
  institution: new Set(["institution_authorization"]),
  campus_service: new Set(["campus_service_qualification"]),
} satisfies Record<(typeof identityTypes)[number], Set<string>>;

const schema = z
  .object({
    type: z.enum(identityTypes).default("student"),
    evidenceType: z.enum(evidenceTypes),
    mediaIds: z.array(z.string().uuid()).min(1).max(3),
    privacyAccepted: z.literal(true),
  })
  .superRefine((value, context) => {
    if (!allowedEvidence[value.type].has(value.evidenceType)) {
      context.addIssue({
        code: "custom",
        path: ["evidenceType"],
        message: "证明材料类型与认证身份不匹配。",
      });
    }
  });

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = schema.parse(await request.json());
    if (!viewer.user.emailVerified)
      throw new ApiError(
        409,
        "email_verification_required",
        "请先验证当前账号邮箱。",
      );
    const db = getDatabase();
    const [open] = await db
      .select()
      .from(verificationRequests)
      .where(
        and(
          eq(verificationRequests.userId, viewer.user.id),
          eq(verificationRequests.type, input.type),
          isNull(verificationRequests.organizationId),
          inArray(verificationRequests.status, [
            "draft",
            "pending",
            "needs_changes",
          ]),
        ),
      )
      .limit(1);
    if (open?.status === "pending")
      throw new ApiError(409, "verification_pending", "已有申请正在审核。");
    const [recent] = await db
      .select({ value: count() })
      .from(verificationRequests)
      .where(
        and(
          eq(verificationRequests.userId, viewer.user.id),
          eq(verificationRequests.type, input.type),
          sql`${verificationRequests.createdAt} > now() - interval '30 days'`,
        ),
      );
    if (Number(recent?.value ?? 0) >= 3 && !open)
      throw new ApiError(
        429,
        "verification_rate_limited",
        "30 天内最多提交 3 次认证申请。",
      );
    for (const mediaId of input.mediaIds)
      await assertMediaOwnedAndReady(mediaId, viewer.user.id, ["verification"]);
    const replacedEvidence =
      open?.status === "needs_changes"
        ? await db
            .select({ mediaId: verificationEvidence.mediaId })
            .from(verificationEvidence)
            .where(eq(verificationEvidence.requestId, open.id))
        : [];

    const [created] = await db.transaction(async (tx) => {
      let rows;
      if (open?.status === "needs_changes") {
        rows = await tx
          .update(verificationRequests)
          .set({
            type: input.type,
            organizationId: null,
            method: "manual_document",
            evidenceType: input.evidenceType,
            college: "",
            year: "",
            stage: input.type === "student" ? "undergraduate" : "other",
            campusEmail: viewer.user.email,
            status: "pending",
            reviewNote: "",
            submittedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(verificationRequests.id, open.id))
          .returning();
        await tx
          .delete(verificationEvidence)
          .where(eq(verificationEvidence.requestId, open.id));
      } else {
        rows = await tx
          .insert(verificationRequests)
          .values({
            userId: viewer.user.id,
            type: input.type,
            organizationId: null,
            method: "manual_document",
            evidenceType: input.evidenceType,
            college: "",
            year: "",
            stage: input.type === "student" ? "undergraduate" : "other",
            campusEmail: viewer.user.email,
            status: "pending",
            submittedAt: new Date(),
          })
          .returning();
      }
      if (!rows[0]) return rows;
      await tx
        .insert(verificationEvidence)
        .values(
          input.mediaIds.map((mediaId, position) => ({
            requestId: rows[0].id,
            mediaId,
            position,
          })),
        );
      await tx
        .insert(verificationAuditLogs)
        .values({
          requestId: rows[0].id,
          actorId: viewer.user.id,
          action: open ? "resubmitted" : "submitted",
        });
      if (viewer.user.campusAccessStatus !== "approved")
        await tx
          .update(users)
          .set({ campusAccessStatus: "pending", updatedAt: new Date() })
          .where(eq(users.id, viewer.user.id));
      return rows;
    });
    if (replacedEvidence.length)
      await cleanupUnreferencedMedia(
        replacedEvidence.map((item) => item.mediaId),
      );
    return created;
  });
}
