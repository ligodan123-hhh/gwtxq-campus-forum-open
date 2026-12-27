import { desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  campusPlaces,
  posts,
  profiles,
  users,
  workflowRecords,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// W10 (additive, read-only): admin patrol view of the current campus-now feed.
// Campus-now is algorithmically composed from approved, published, public
// errand / buddy / lost posts (see lib/server/campus-now.ts). This endpoint
// does not add a manual placement table; it just lets operations inspect what
// is currently on the feed and route takedowns through content moderation.
export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("content.review");
    const db = getDatabase();
    const rows = await db
      .select({
        id: posts.id,
        type: posts.type,
        title: posts.title,
        summary: posts.summary,
        locationLabel: posts.locationLabel,
        createdAt: posts.createdAt,
        publishedAt: posts.publishedAt,
        placeName: campusPlaces.canonicalName,
        campus: campusPlaces.campus,
        authorId: users.id,
        authorNickname: profiles.nickname,
        authorHandle: users.handle,
        joinedCount: sql<number>`(
          select count(*)::int
          from ${workflowRecords}
          where ${workflowRecords.entityType} = 'buddy'
            and ${workflowRecords.entityId} = ${posts.id}
            and ${workflowRecords.stage} = 'joined'
            and ${workflowRecords.status} = 'active'
        )`,
      })
      .from(posts)
      .innerJoin(users, eq(users.id, posts.authorId))
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(campusPlaces, eq(campusPlaces.id, posts.campusPlaceId))
      .where(
        sql`${posts.type} in ('errand','buddy','lost')
          and ${posts.status} = 'active'
          and ${posts.auditStatus} = 'approved'
          and ${posts.publicationState} = 'published'
          and ${posts.visibility} = 'public'
          and ${posts.moderationVisibility} = 'public'
          and ${posts.deletedAt} is null
          and ${users.lifecycleStatus} <> 'deleted'`,
      )
      .orderBy(desc(posts.createdAt))
      .limit(50);

    const byType = new Map<string, number>();
    for (const row of rows) {
      byType.set(row.type, (byType.get(row.type) ?? 0) + 1);
    }

    return {
      items: rows.map((row) => ({
        id: row.id,
        type: row.type,
        title: row.title,
        summary: row.summary,
        location: row.placeName || row.locationLabel,
        campus: row.campus ?? "广外校园",
        joinedCount: Number(row.joinedCount ?? 0),
        createdAt: row.createdAt.toISOString(),
        publishedAt: row.publishedAt?.toISOString() ?? null,
        author: {
          id: row.authorId,
          nickname: row.authorNickname,
          handle: row.authorHandle,
        },
      })),
      distribution: Array.from(byType.entries()).map(([type, count]) => ({
        type,
        count,
      })),
    };
  });
}
