import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  notExists,
  or,
  sql,
} from "drizzle-orm";

import {
  projectCampusNowCandidate,
  sortCampusNowItems,
  type CampusNowItem,
} from "@/lib/campus-now";
import { getDatabase } from "@/lib/server/db/client";
import {
  blocks,
  campusPlaces,
  moderationActions,
  posts,
  profiles,
  users,
  workflowRecords,
} from "@/lib/server/db/schema";

export async function listCampusNow(input: {
  viewerId: string;
  limit?: number;
  now?: Date;
}): Promise<CampusNowItem[]> {
  const db = getDatabase();
  const now = input.now ?? new Date();
  const limit = Math.min(Math.max(input.limit ?? 8, 1), 12);
  const viewerBlockedAuthor = db
    .select({ value: sql`1` })
    .from(blocks)
    .where(and(eq(blocks.blockerId, input.viewerId), eq(blocks.blockedId, posts.authorId)));
  const authorBlockedViewer = db
    .select({ value: sql`1` })
    .from(blocks)
    .where(and(eq(blocks.blockerId, posts.authorId), eq(blocks.blockedId, input.viewerId)));
  const authorCannotCoordinate = db
    .select({ value: sql`1` })
    .from(moderationActions)
    .where(and(
      eq(moderationActions.subjectUserId, posts.authorId),
      eq(moderationActions.status, "active"),
      inArray(moderationActions.actionType, ["account_suspend", "dm_restrict"]),
      lte(moderationActions.startsAt, now),
      or(isNull(moderationActions.expiresAt), gt(moderationActions.expiresAt, now)),
    ));

  const rows = await db
    .select({
      id: posts.id,
      type: posts.type,
      title: posts.title,
      summary: posts.summary,
      featureData: posts.featureData,
      locationLabel: posts.locationLabel,
      createdAt: posts.createdAt,
      placeName: campusPlaces.canonicalName,
      campus: campusPlaces.campus,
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
    .innerJoin(profiles, eq(profiles.userId, posts.authorId))
    .leftJoin(campusPlaces, eq(campusPlaces.id, posts.campusPlaceId))
    .where(and(
      inArray(posts.type, ["errand", "buddy", "lost"]),
      eq(posts.status, "active"),
      eq(posts.auditStatus, "approved"),
      eq(posts.publicationState, "published"),
      eq(posts.visibility, "public"),
      isNull(posts.deletedAt),
      notExists(viewerBlockedAuthor),
      notExists(authorBlockedViewer),
      notExists(authorCannotCoordinate),
    ))
    .orderBy(desc(posts.createdAt), desc(posts.id))
    .limit(100);

  return sortCampusNowItems(
    rows.flatMap((row) => {
      if (row.type !== "errand" && row.type !== "buddy" && row.type !== "lost") return [];
      const item = projectCampusNowCandidate({
        id: row.id,
        type: row.type,
        title: row.title,
        summary: row.summary,
        featureData: row.featureData,
        placeName: row.placeName || row.locationLabel,
        campus: row.campus || "广外校园",
        createdAt: row.createdAt.toISOString(),
        detailHref: `/posts/${row.id}`,
        joinedCount: Number(row.joinedCount),
      }, now);
      return item ? [item] : [];
    }),
    now,
  ).slice(0, limit);
}
