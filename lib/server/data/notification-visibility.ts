import { sql } from "drizzle-orm";

import { notifications, posts } from "@/lib/server/db/schema";

export const visibleNotificationCondition = sql<boolean>`(
  ${notifications.entityType} is distinct from 'post'
  or exists (
    select 1
    from ${posts}
    where ${posts.id}::text = ${notifications.entityId}
      and ${posts.deletedAt} is null
  )
)`;
