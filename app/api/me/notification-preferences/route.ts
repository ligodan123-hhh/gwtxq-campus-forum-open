import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { NOTIFICATION_DND_RANGES, notificationPreferenceMap, readNotificationPreferences } from "@/lib/notification-preferences";
import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { userPreferences } from "@/lib/server/db/schema";
import { isPushEnabled } from "@/lib/server/push/sender";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const patchSchema = z.object({
  enabled: z.boolean().optional(), comments: z.boolean().optional(), likes: z.boolean().optional(), messages: z.boolean().optional(),
  follows: z.boolean().optional(), announcements: z.boolean().optional(), activity: z.boolean().optional(), dnd: z.boolean().optional(),
  dndRange: z.enum(NOTIFICATION_DND_RANGES).optional(),
}).strict().refine(patch => Object.keys(patch).length > 0, "请选择要保存的通知设置。");

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const [row] = await getDatabase().select({ privacy: userPreferences.privacy }).from(userPreferences).where(eq(userPreferences.userId, viewer.user.id)).limit(1);
    return { preferences: readNotificationPreferences(row?.privacy), pushAvailable: isPushEnabled() };
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = patchSchema.parse(await request.json());
    if (input.enabled === true && !isPushEnabled()) throw new ApiError(409, "push_unavailable", "推送通知暂未开放，其他提醒偏好仍可保存。");
    return getDatabase().transaction(async transaction => {
      await transaction.insert(userPreferences).values({ userId: viewer.user.id }).onConflictDoNothing();
      const [current] = await transaction.select({ privacy: userPreferences.privacy }).from(userPreferences)
        .where(eq(userPreferences.userId, viewer.user.id)).for("update");
      // Normalize all values under the row lock so partial edits retain historic preferences.
      const patch = notificationPreferenceMap({ ...readNotificationPreferences(current.privacy), ...input });
      const [row] = await transaction.update(userPreferences).set({
        privacy: sql`(${userPreferences.privacy} - 'notificationPreferences') || ${JSON.stringify(patch)}::jsonb`,
        updatedAt: new Date(),
      }).where(eq(userPreferences.userId, viewer.user.id)).returning({ privacy: userPreferences.privacy });
      return { preferences: readNotificationPreferences(row.privacy), pushAvailable: isPushEnabled() };
    });
  });
}
