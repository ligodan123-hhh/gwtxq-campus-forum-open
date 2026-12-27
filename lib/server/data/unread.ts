import { and, count, eq, isNull, sql } from "drizzle-orm";
import { cache } from "react";

import type { UnreadSummary } from "@/lib/message-center";
import { getDatabase } from "@/lib/server/db/client";
import { queryRows } from "@/lib/server/db/query-result";
import { listAnnouncementArchive } from "@/lib/server/announcements";
import { visibleNotificationCondition } from "@/lib/server/data/notification-visibility";
import {
  notifications,
  users,
} from "@/lib/server/db/schema";

type ConversationUnreadRow = {
  type: "dm" | "group";
  unread: number | string;
};

export const getServerUnreadSummary = cache(
  async (userId: string): Promise<UnreadSummary> => {
  const db = getDatabase();
  const [user] = await db
    .select({ campusAccessStatus: users.campusAccessStatus })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const [notificationRows, conversationResult, announcementItems] = await Promise.all([
    db
      .select({ category: notifications.category, value: count() })
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientId, userId),
          isNull(notifications.readAt),
          visibleNotificationCondition,
        ),
      )
      .groupBy(notifications.category),
    db.execute<ConversationUnreadRow>(sql`
      select c.type, count(m.id)::int as unread
      from conversation_members cm
      inner join conversations c on c.id = cm.conversation_id
      left join messages last_read on last_read.id = cm.last_read_message_id
      left join messages m
        on m.conversation_id = cm.conversation_id
        and m.sender_id <> ${userId}
        and m.deleted_at is null
        and (
          last_read.created_at is null
          or m.created_at > last_read.created_at
          or (m.created_at = last_read.created_at and m.id > last_read.id)
        )
      where cm.user_id = ${userId} and cm.archived_at is null
      group by c.type
    `),
    listAnnouncementArchive({
      userId,
      verified: user?.campusAccessStatus === "approved",
      limit: 100,
    }),
  ]);

  const notificationByCategory = {
    interactions: 0,
    announcements: announcementItems.filter(
      (item) =>
        item.receipt?.version !== item.version || !item.receipt?.readAt,
    ).length,
    system: 0,
  };
  for (const row of notificationRows) {
    const category =
      row.category === "announcements"
        ? "announcements"
        : row.category === "likes" ||
            row.category === "comments" ||
            row.category === "follows" ||
            row.category === "social"
          ? "interactions"
          : "system";
    notificationByCategory[category] += Number(row.value ?? 0);
  }
  let dm = 0;
  let group = 0;
  for (const row of queryRows<ConversationUnreadRow>(conversationResult)) {
    if (row.type === "dm") dm += Number(row.unread ?? 0);
    else group += Number(row.unread ?? 0);
  }
  const notificationTotal = Object.values(notificationByCategory).reduce(
    (total, value) => total + value,
    0,
  );
  return {
    total: dm + group + notificationTotal,
    chat: dm + group,
    notifications: notificationTotal,
    dm,
    group,
    notificationByCategory,
  };
});
