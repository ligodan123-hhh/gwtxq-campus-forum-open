import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { resolveNotificationTarget } from "@/lib/notification-target";
import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { visibleNotificationCondition } from "@/lib/server/data/notification-visibility";
import { getDatabase } from "@/lib/server/db/client";
import { notifications } from "@/lib/server/db/schema";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const [item] = await getDatabase()
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientId, viewer.user.id),
          eq(notifications.presentation, "important"),
          isNull(notifications.presentedAt),
          visibleNotificationCondition,
        ),
      )
      .orderBy(asc(notifications.createdAt))
      .limit(1);
    if (!item) return { item: null };
    return {
      item: {
        id: item.id,
        title: item.title,
        body: item.body,
        createdAt: item.createdAt.toISOString(),
        target: resolveNotificationTarget(
          item.entityType,
          item.entityId,
          item.category,
        ),
      },
    };
  });
}

const presentationSchema = z.object({ id: z.string().uuid() });

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const input = presentationSchema.parse(await request.json());
    const now = new Date();
    const [updated] = await getDatabase()
      .update(notifications)
      .set({ presentedAt: now, readAt: now })
      .where(
        and(
          eq(notifications.id, input.id),
          eq(notifications.recipientId, viewer.user.id),
          eq(notifications.presentation, "important"),
        ),
      )
      .returning({ id: notifications.id });
    if (!updated)
      throw new ApiError(404, "notification_not_found", "这条重要通知已处理或不存在。");
    return { id: updated.id, presentedAt: now.toISOString() };
  });
}
