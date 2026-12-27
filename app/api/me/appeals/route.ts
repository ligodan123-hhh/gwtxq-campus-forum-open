import { desc, eq } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { moderationActions, moderationAppeals } from "@/lib/server/db/schema";
import { toAppealViewModel } from "@/lib/server/moderation-service";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const rows = await getDatabase()
      .select({ appeal: moderationAppeals, action: moderationActions })
      .from(moderationAppeals)
      .innerJoin(moderationActions, eq(moderationActions.id, moderationAppeals.actionId))
      .where(eq(moderationAppeals.appellantId, viewer.user.id))
      .orderBy(desc(moderationAppeals.submittedAt));
    return rows.map(({ appeal, action }) => toAppealViewModel(appeal, action));
  });
}
