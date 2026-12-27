import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { toReportViewModel } from "@/lib/server/data/reports";
import { getDatabase } from "@/lib/server/db/client";
import { reports } from "@/lib/server/db/schema";

const statusSchema = z.enum([
  "received",
  "in_review",
  "resolved",
  "dismissed",
]);

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const rawStatus = new URL(request.url).searchParams.get("status");
    const status = rawStatus ? statusSchema.parse(rawStatus) : null;
    const rows = await getDatabase()
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.reporterId, viewer.user.id),
          status ? eq(reports.status, status) : undefined,
        ),
      )
      .orderBy(desc(reports.createdAt))
      .limit(100);
    return rows.map(toReportViewModel);
  });
}
