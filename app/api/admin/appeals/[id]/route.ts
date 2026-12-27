import { desc, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  moderationActions,
  moderationAppeals,
  moderationAuditLogs,
  profiles,
  staffAccounts,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { loadModerationReviewContext } from "@/lib/server/moderation-review-context";
import {
  decideModerationAppeal,
  getAllowedAppealAdjustments,
  toAppealViewModel,
} from "@/lib/server/moderation-service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    await requirePlatformCapability("appeal.review");
    const { id } = await params;
    const db = getDatabase();
    const [row] = await db
      .select({
        appeal: moderationAppeals,
        action: moderationActions,
        appellant: profiles,
      })
      .from(moderationAppeals)
      .innerJoin(
        moderationActions,
        eq(moderationActions.id, moderationAppeals.actionId),
      )
      .innerJoin(profiles, eq(profiles.userId, moderationAppeals.appellantId))
      .where(eq(moderationAppeals.id, id))
      .limit(1);
    if (!row) throw new ApiError(404, "not_found", "申诉记录不存在。");
    const [audit, reviewContext] = await Promise.all([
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
      .where(eq(moderationAuditLogs.appealId, id))
      .orderBy(desc(moderationAuditLogs.createdAt)),
      row.action.targetType === "post" || row.action.targetType === "comment"
        ? loadModerationReviewContext(
            row.action.targetType,
            row.action.targetId,
          ).catch(() => null)
        : Promise.resolve(null),
    ]);
    const item = toAppealViewModel(row.appeal, row.action);
    return {
      ...item,
      allowedAdjustments: getAllowedAppealAdjustments(item.action.actionType),
      reviewContext,
      appellant: { id: row.appellant.userId, nickname: row.appellant.nickname },
      audit: audit.map(({ item: auditItem, legacyActor, staffActor }) => ({
        id: auditItem.id,
        eventType: auditItem.eventType,
        note: auditItem.note,
        actorName:
          staffActor?.displayName ?? legacyActor?.nickname ?? "系统",
        createdAt: auditItem.createdAt.toISOString(),
      })),
    };
  });
}

const decisionSchema = z.object({
  decision: z.enum(["upheld", "adjusted", "overturned"]),
  decisionNote: z.string().trim().min(10).max(1000),
  replacementActionType: z
    .enum([
      "content_hide",
      "content_remove",
      "user_warning",
      "posting_restrict",
      "dm_restrict",
      "account_suspend",
      "circle_freeze",
      "organization_freeze",
    ])
    .optional(),
  replacementExpiresAt: z.string().datetime().nullable().optional(),
  idempotencyKey: z.string().min(8).max(120),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("appeal.review");
    const { id } = await params;
    const input = decisionSchema.parse(await request.json());
    const replacementExpiresAt = input.replacementExpiresAt
      ? new Date(input.replacementExpiresAt)
      : input.replacementExpiresAt === null
        ? null
        : undefined;
    return decideModerationAppeal({
      appealId: id,
      reviewerId: staff.staffAccount.id,
      reviewerRole: staff.staffAccount.role,
      decision: input.decision,
      decisionNote: input.decisionNote,
      replacementActionType: input.replacementActionType,
      replacementExpiresAt,
      idempotencyKey: input.idempotencyKey,
    });
  });
}
