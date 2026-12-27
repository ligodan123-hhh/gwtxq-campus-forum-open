import { desc, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { toReportViewModel } from "@/lib/server/data/reports";
import { getDatabase } from "@/lib/server/db/client";
import { moderationCases, profiles, reports } from "@/lib/server/db/schema";
import { updateModerationCase } from "@/lib/server/moderation-service";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const statusSchema = z.enum([
  "received",
  "in_review",
  "resolved",
  "dismissed",
]);

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("report.read");
    const rawStatus = new URL(request.url).searchParams.get("status");
    const status = rawStatus ? statusSchema.parse(rawStatus) : null;
    const rows = await getDatabase()
      .select({ report: reports, reporter: profiles })
      .from(reports)
      .innerJoin(profiles, eq(profiles.userId, reports.reporterId))
      .where(status ? eq(reports.status, status) : undefined)
      .orderBy(desc(reports.createdAt))
      .limit(100);
    return rows.map(({ report, reporter }) => ({
      ...toReportViewModel(report),
      reporter: {
        id: reporter.userId,
        nickname: reporter.nickname,
      },
    }));
  });
}

const updateSchema = z.object({
  id: z.string().uuid(),
  status: statusSchema,
  handlingNote: z.string().trim().max(500).default(""),
});

export async function PATCH(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("report.resolve");
    const input = updateSchema.parse(await request.json());
    const db = getDatabase();
    const [report] = await db
      .select()
      .from(reports)
      .where(eq(reports.id, input.id))
      .limit(1);
    if (!report) throw new ApiError(404, "not_found", "举报记录不存在。");
    if (!report.caseId) {
      throw new ApiError(409, "legacy_report", "旧版举报需要先迁移为治理案件。");
    }
    if (input.status === "resolved") {
      throw new ApiError(
        409,
        "moderation_action_required",
        "举报不能脱离治理处置直接标记为已处理，请进入案件选择具体处置。",
      );
    }
    const [moderationCase] = await db
      .select()
      .from(moderationCases)
      .where(eq(moderationCases.id, report.caseId))
      .limit(1);
    if (!moderationCase) throw new ApiError(404, "case_not_found", "治理案件不存在。");
    await updateModerationCase({
      caseId: moderationCase.id,
      expectedVersion: moderationCase.version,
      operation:
        input.status === "dismissed"
          ? "no_violation"
          : input.status === "in_review"
            ? "claim"
            : "release",
      actorId: staff.staffAccount.id,
      note: input.handlingNote,
    });
    const [updated] = await db
      .select()
      .from(reports)
      .where(eq(reports.id, input.id))
      .limit(1);
    return toReportViewModel(updated);
  });
}
