import { and, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import {
  createAdminListPage,
  parseAdminListPagination,
} from "@/lib/admin-pagination";
import { MODERATION_TARGET_TYPES } from "@/lib/moderation";
import { ApiError, withApi } from "@/lib/server/api-response";
import { toModerationCaseViewModel } from "@/lib/server/data/moderation";
import { resolveReportTarget } from "@/lib/server/data/reports";
import { getDatabase } from "@/lib/server/db/client";
import {
  moderationAuditLogs,
  moderationCases,
  reports,
  staffAccounts,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const statusSchema = z.enum(["open", "in_review", "actioned", "no_violation"]);

export async function GET(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("report.read");
    const search = new URL(request.url).searchParams;
    const rawStatus = search.get("status");
    const status = rawStatus && rawStatus !== "all" ? statusSchema.parse(rawStatus) : null;
    const rawTargetType = search.get("targetType");
    const targetType =
      rawTargetType && rawTargetType !== "all"
        ? z.enum(MODERATION_TARGET_TYPES).parse(rawTargetType)
        : null;
    const rawAssignedTo = search.get("assignedTo");
    const assignedTo =
      rawAssignedTo && !["all", "me", "unassigned"].includes(rawAssignedTo)
        ? z.string().uuid().parse(rawAssignedTo)
        : rawAssignedTo;
    const query = (search.get("q") ?? "").trim();
    const pattern = `%${query}%`;
    const { limit, offset } = parseAdminListPagination(search);
    const db = getDatabase();
    const rows = await db
      .select({ item: moderationCases, assignee: staffAccounts })
      .from(moderationCases)
      .leftJoin(
        staffAccounts,
        eq(staffAccounts.id, moderationCases.assignedStaffId),
      )
      .where(
        and(
          status ? eq(moderationCases.status, status) : undefined,
          targetType ? eq(moderationCases.targetType, targetType) : undefined,
          assignedTo === "me"
            ? eq(moderationCases.assignedStaffId, staff.staffAccount.id)
            : assignedTo === "unassigned"
              ? and(
                  isNull(moderationCases.assignedStaffId),
                  isNull(moderationCases.assignedTo),
                )
              : assignedTo && assignedTo !== "all"
                ? eq(moderationCases.assignedStaffId, assignedTo)
                : undefined,
          query
            ? or(
                ilike(moderationCases.targetTitle, pattern),
                ilike(moderationCases.targetId, pattern),
                sql`exists (
                  select 1
                  from ${reports} as search_report
                  where search_report.case_id = ${moderationCases.id}
                    and (
                      search_report.reason ilike ${pattern}
                      or search_report.detail ilike ${pattern}
                    )
                )`,
              )
            : undefined,
        ),
      )
      .orderBy(desc(moderationCases.updatedAt), desc(moderationCases.id))
      .limit(limit + 1)
      .offset(offset);
    const resultPage = createAdminListPage(rows, offset, limit);
    const page = resultPage.items;
    const ids = page.map((row) => row.item.id);
    const reportCounts = ids.length
      ? await db
          .select({ caseId: reports.caseId, total: count() })
          .from(reports)
          .where(inArray(reports.caseId, ids))
          .groupBy(reports.caseId)
      : [];
    const byCase = new Map(reportCounts.map((row) => [row.caseId, Number(row.total)]));
    const assigneeRows = await db
      .select({
        userId: staffAccounts.id,
        role: staffAccounts.role,
        nickname: staffAccounts.displayName,
      })
      .from(staffAccounts)
      .where(eq(staffAccounts.status, "active"))
      .orderBy(staffAccounts.displayName);
    const assignees = [
      ...new Map(
        assigneeRows.map((row) => [
          row.userId,
          {
            userId: row.userId,
            nickname: row.nickname,
            role: row.role,
          },
        ]),
      ).values(),
    ];
    return {
      items: page.map(({ item, assignee }) =>
        toModerationCaseViewModel(item, {
          reportCount: byCase.get(item.id) ?? 0,
          assignedToName: assignee?.displayName,
        }),
      ),
      nextCursor: resultPage.nextCursor,
      assignees,
    };
  });
}

const createSchema = z.object({
  targetType: z.enum(MODERATION_TARGET_TYPES),
  targetId: z.string().min(1).max(120),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("content.review");
    const input = createSchema.parse(await request.json());
    const target = await resolveReportTarget(
      staff.staffAccount.id,
      input.targetType,
      input.targetId,
      { staffAccess: true },
    );
    const db = getDatabase();
    const [existing] = await db
      .select()
      .from(moderationCases)
      .where(
        and(
          eq(moderationCases.targetType, input.targetType),
          eq(moderationCases.targetId, input.targetId),
          inArray(moderationCases.status, ["open", "in_review"]),
        ),
      )
      .limit(1);
    if (existing) return toModerationCaseViewModel(existing);
    const [created] = await db
      .insert(moderationCases)
      .values({
        source: "staff_review",
        targetType: input.targetType,
        targetId: input.targetId,
        targetOwnerId: target.ownerId ?? null,
        targetTitle: target.title,
        snapshot: target.snapshot ?? { title: target.title },
        assignedStaffId: staff.staffAccount.id,
        status: "in_review",
      })
      .returning();
    if (!created) throw new ApiError(409, "case_conflict", "治理案件创建冲突。");
    await db.insert(moderationAuditLogs).values({
      caseId: created.id,
      actorStaffId: staff.staffAccount.id,
      eventType: "staff_case_created",
      entityType: "moderation_case",
      entityId: created.id,
      detail: {},
    });
    return toModerationCaseViewModel(created);
  });
}
