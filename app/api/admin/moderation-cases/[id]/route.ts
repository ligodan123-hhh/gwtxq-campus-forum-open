import { desc, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { toModerationCaseViewModel } from "@/lib/server/data/moderation";
import { toReportViewModel } from "@/lib/server/data/reports";
import { resolveReportTarget } from "@/lib/server/data/reports";
import { getDatabase } from "@/lib/server/db/client";
import {
  moderationActions,
  moderationAuditLogs,
  moderationCases,
  profiles,
  reports,
  staffAccounts,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import {
  toModerationActionViewModel,
  updateModerationCase,
} from "@/lib/server/moderation-service";
import { loadModerationReviewContext } from "@/lib/server/moderation-review-context";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("report.read");
    const { id } = await params;
    const db = getDatabase();
    const [row] = await db
      .select({
        item: moderationCases,
        legacyAssignee: profiles,
        staffAssignee: staffAccounts,
      })
      .from(moderationCases)
      .leftJoin(profiles, eq(profiles.userId, moderationCases.assignedTo))
      .leftJoin(
        staffAccounts,
        eq(staffAccounts.id, moderationCases.assignedStaffId),
      )
      .where(eq(moderationCases.id, id))
      .limit(1);
    if (!row) throw new ApiError(404, "not_found", "治理案件不存在。");

    const [reportRows, actionRows, auditRows, currentTarget, reviewContext] = await Promise.all([
      db
        .select({ item: reports, actor: profiles })
        .from(reports)
        .innerJoin(profiles, eq(profiles.userId, reports.reporterId))
        .where(eq(reports.caseId, id))
        .orderBy(desc(reports.createdAt)),
      db
        .select({
          item: moderationActions,
          legacyActor: profiles,
          staffActor: staffAccounts,
        })
        .from(moderationActions)
        .leftJoin(profiles, eq(profiles.userId, moderationActions.createdBy))
        .leftJoin(
          staffAccounts,
          eq(staffAccounts.id, moderationActions.createdByStaffId),
        )
        .where(eq(moderationActions.caseId, id))
        .orderBy(desc(moderationActions.createdAt)),
      db
        .select({
          item: moderationAuditLogs,
          legacyActor: profiles,
          staffActor: staffAccounts,
        })
        .from(moderationAuditLogs)
        .leftJoin(profiles, eq(profiles.userId, moderationAuditLogs.actorId))
        .leftJoin(
          staffAccounts,
          eq(staffAccounts.id, moderationAuditLogs.actorStaffId),
        )
        .where(eq(moderationAuditLogs.caseId, id))
        .orderBy(desc(moderationAuditLogs.createdAt)),
      resolveReportTarget(
        staff.staffAccount.id,
        row.item.targetType,
        row.item.targetId,
        { staffAccess: true },
      ).catch(() => null),
      row.item.targetType === "post" || row.item.targetType === "comment"
        ? loadModerationReviewContext(row.item.targetType, row.item.targetId).catch(
            () => null,
          )
        : Promise.resolve(null),
    ]);

    return {
      item: toModerationCaseViewModel(row.item, {
        reportCount: reportRows.length,
        assignedToName:
          row.staffAssignee?.displayName ?? row.legacyAssignee?.nickname,
      }),
      reports: reportRows.map(({ item, actor }) => ({
        ...toReportViewModel(item),
        reporter: { id: actor.userId, nickname: actor.nickname },
      })),
      currentTarget: currentTarget
        ? {
            available: true,
            title: currentTarget.title,
            snapshot: currentTarget.snapshot ?? { title: currentTarget.title },
          }
        : {
            available: false,
            title: row.item.targetTitle,
            snapshot: null,
          },
      reviewContext,
      actions: actionRows.map(({ item, legacyActor, staffActor }) => ({
        ...toModerationActionViewModel(item),
        createdByName:
          staffActor?.displayName ?? legacyActor?.nickname ?? "未知审核人员",
      })),
      audit: auditRows.map(({ item, legacyActor, staffActor }) => ({
        id: item.id,
        eventType: item.eventType,
        entityType: item.entityType,
        entityId: item.entityId,
        detail: item.detail,
        note: item.note,
        actorId: item.actorStaffId ?? item.actorId,
        actorName:
          staffActor?.displayName ?? legacyActor?.nickname ?? "系统",
        createdAt: item.createdAt.toISOString(),
      })),
    };
  });
}

const updateSchema = z.object({
  expectedVersion: z.number().int().positive(),
  operation: z.enum(["claim", "assign", "release", "no_violation"]),
  assignedTo: z.string().uuid().nullable().optional(),
  note: z.string().trim().max(1000).default(""),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const input = updateSchema.parse(await request.json());
    const capability =
      input.operation === "no_violation" ? "report.resolve" : "report.assign";
    const staff = await requirePlatformCapability(capability);
    const { id } = await params;
    const updated = await updateModerationCase({
      caseId: id,
      expectedVersion: input.expectedVersion,
      operation: input.operation,
      actorId: staff.staffAccount.id,
      assignedTo: input.assignedTo,
      canAssignOthers: staff.staffAccount.role === "owner",
      note: input.note,
    });
    return toModerationCaseViewModel(updated);
  });
}
