import { and, eq, lte } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  circles,
  notifications,
  posts,
  postScheduleExecutions,
} from "@/lib/server/db/schema";
import { authorizeInternalJob } from "@/lib/server/internal-jobs";

export const dynamic = "force-dynamic";

async function runScheduledPublishing(request: Request) {
  return withApi(async () => {
    authorizeInternalJob(request, process.env.PUBLISHING_CRON_SECRET);
    const db = getDatabase();
    const now = new Date();
    const due = await db
      .select({
        schedule: postScheduleExecutions,
        post: posts,
        circleLifecycleStatus: circles.lifecycleStatus,
      })
      .from(postScheduleExecutions)
      .innerJoin(posts, eq(posts.id, postScheduleExecutions.postId))
      .leftJoin(circles, eq(circles.id, posts.circleId))
      .where(
        and(
          eq(postScheduleExecutions.status, "pending"),
          lte(postScheduleExecutions.dueAt, now),
        ),
      )
      .limit(100);

    let published = 0;
    let held = 0;
    let cancelled = 0;
    for (const item of due) {
      if (item.post.publicationState !== "scheduled" || item.post.deletedAt) {
        await db
          .update(postScheduleExecutions)
          .set({
            status: "cancelled",
            resultNote: "内容已取消排期或删除。",
            executedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(postScheduleExecutions.id, item.schedule.id),
              eq(postScheduleExecutions.status, "pending"),
            ),
          );
        cancelled += 1;
        continue;
      }
      if (
        item.post.circleId &&
        item.circleLifecycleStatus !== "active"
      ) {
        const changed = await db
          .update(postScheduleExecutions)
          .set({
            status: "held",
            resultNote: "原所属圈子已关闭，排期不会自动发布。",
            executedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(postScheduleExecutions.id, item.schedule.id),
              eq(postScheduleExecutions.status, "pending"),
            ),
          )
          .returning({ id: postScheduleExecutions.id });
        if (changed.length) {
          await db
            .insert(notifications)
            .values({
              recipientId: item.post.authorId,
              category: "content",
              eventKey: `scheduled-post-circle-closed:${item.post.id}`,
              entityType: "post",
              entityId: item.post.id,
              title: "定时内容暂缓发布",
              body: "原所属圈子已经关闭，这条定时内容不会自动发布。",
            })
            .onConflictDoNothing();
          held += 1;
        }
        continue;
      }
      if (item.post.auditStatus !== "approved") {
        const changed = await db
          .update(postScheduleExecutions)
          .set({
            status: "held",
            resultNote: "到达发布时间时尚未通过审核。",
            executedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(postScheduleExecutions.id, item.schedule.id),
              eq(postScheduleExecutions.status, "pending"),
            ),
          )
          .returning({ id: postScheduleExecutions.id });
        if (changed.length) {
          await db
            .insert(notifications)
            .values({
              recipientId: item.post.authorId,
              category: "content",
              eventKey: `scheduled-post-held:${item.post.id}`,
              entityType: "post",
              entityId: item.post.id,
              title: "定时内容暂缓发布",
              body: "内容到达排期时间时尚未通过审核，审核通过后可重新安排发布。",
            })
            .onConflictDoNothing();
          held += 1;
        }
        continue;
      }
      const changed = await db.transaction(async (tx) => {
        const scheduleRows = await tx
          .update(postScheduleExecutions)
          .set({
            status: "published",
            resultNote: "已按排期发布。",
            executedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(postScheduleExecutions.id, item.schedule.id),
              eq(postScheduleExecutions.status, "pending"),
            ),
          )
          .returning({ id: postScheduleExecutions.id });
        if (!scheduleRows.length) return false;
        await tx
          .update(posts)
          .set({
            publicationState: "published",
            publishedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(posts.id, item.post.id),
              eq(posts.publicationState, "scheduled"),
            ),
          );
        return true;
      });
      if (changed) published += 1;
    }
    return { scanned: due.length, published, held, cancelled };
  });
}

export const GET = runScheduledPublishing;
export const POST = runScheduledPublishing;
