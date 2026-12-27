import { desc, eq } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { moderationActions } from "@/lib/server/db/schema";
import {
  getEffectiveRestrictions,
  toModerationActionViewModel,
} from "@/lib/server/moderation-service";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const [effective, history] = await Promise.all([
      getEffectiveRestrictions(viewer.user.id),
      getDatabase()
        .select()
        .from(moderationActions)
        .where(eq(moderationActions.subjectUserId, viewer.user.id))
        .orderBy(desc(moderationActions.createdAt))
        .limit(100),
    ]);
    return {
      effective,
      history: history.map((item) => toModerationActionViewModel(item)),
    };
  });
}
