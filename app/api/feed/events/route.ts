import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  feedEvents,
  feedSessionItems,
  feedSessions,
  posts,
} from "@/lib/server/db/schema";

const schema = z.object({
  events: z
    .array(
      z.object({
        postId: z.string().uuid(),
        sessionId: z.string().uuid().nullable().optional(),
        type: z.enum(["impression", "open", "not_interested", "hide"]),
        eventId: z.string().trim().min(1).max(80).optional(),
      }),
    )
    .min(1)
    .max(50),
});

const undoSchema = z.object({
  postId: z.string().uuid(),
  type: z.enum(["not_interested", "hide"]),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const input = schema.parse(await request.json());
    const db = getDatabase();
    const requestedPostIds = [...new Set(input.events.map((event) => event.postId))];
    const requestedSessionIds = [
      ...new Set(
        input.events
          .map((event) => event.sessionId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const [postRows, sessionRows, sessionItemRows] = await Promise.all([
      db
        .select({ id: posts.id })
        .from(posts)
        .where(inArray(posts.id, requestedPostIds)),
      requestedSessionIds.length
        ? db
            .select({ id: feedSessions.id })
            .from(feedSessions)
            .where(
              and(
                inArray(feedSessions.id, requestedSessionIds),
                eq(feedSessions.userId, viewer.user.id),
              ),
            )
        : [],
      requestedSessionIds.length
        ? db
            .select({
              sessionId: feedSessionItems.sessionId,
              postId: feedSessionItems.postId,
            })
            .from(feedSessionItems)
            .where(
              and(
                inArray(feedSessionItems.sessionId, requestedSessionIds),
                inArray(feedSessionItems.postId, requestedPostIds),
              ),
            )
        : [],
    ]);
    if (sessionRows.length !== requestedSessionIds.length) {
      throw new ApiError(
        403,
        "invalid_feed_session",
        "推荐会话不属于当前账号。",
      );
    }
    const validPosts = new Set(postRows.map((post) => post.id));
    const validSessionItems = new Set(
      sessionItemRows.map((item) => `${item.sessionId}:${item.postId}`),
    );
    const values = input.events.flatMap((event) => {
      if (!validPosts.has(event.postId)) return [];
      if (
        event.sessionId &&
        !validSessionItems.has(`${event.sessionId}:${event.postId}`)
      ) {
        throw new ApiError(
          403,
          "invalid_feed_item",
          "内容不属于指定推荐会话。",
        );
      }
      const suffix =
        event.eventId ??
        (event.type === "impression"
          ? (event.sessionId ?? "direct")
          : crypto.randomUUID());
      return [
        {
          userId: viewer.user.id,
          postId: event.postId,
          sessionId: event.sessionId ?? null,
          eventType: event.type,
          eventKey: `${viewer.user.id}:${event.postId}:${event.type}:${suffix}`,
        },
      ];
    });
    const created = values.length
      ? await db
          .insert(feedEvents)
          .values(values)
          .onConflictDoNothing()
          .returning({ id: feedEvents.id })
      : [];
    return { inserted: created.length };
  });
}

export async function DELETE(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const input = undoSchema.parse(await request.json());
    const removed = await getDatabase()
      .delete(feedEvents)
      .where(
        and(
          eq(feedEvents.userId, viewer.user.id),
          eq(feedEvents.postId, input.postId),
          eq(feedEvents.eventType, input.type),
        ),
      )
      .returning({ id: feedEvents.id });
    return { removed: removed.length };
  });
}
