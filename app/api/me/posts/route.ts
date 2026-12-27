import { and, desc, eq, inArray } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { listAuthorPosts } from "@/lib/server/data/posts";
import { getDatabase } from "@/lib/server/db/client";
import {
  moderationActions,
  workflowRecords,
} from "@/lib/server/db/schema";
import { toModerationActionViewModel } from "@/lib/server/moderation-service";

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const items = await listAuthorPosts(viewer.user.id, viewer.user.id);
    const search = new URL(request.url).searchParams;
    const managementMode = search.get("manage") === "1";
    if (!managementMode) return items;

    const db = getDatabase();
    const [workflowRows, moderationRows] = items.length
      ? await Promise.all([
          db
          .select({ entityId: workflowRecords.entityId })
          .from(workflowRecords)
          .where(
            and(
              eq(workflowRecords.ownerId, viewer.user.id),
              inArray(workflowRecords.entityId, items.map((item) => item.id)),
              inArray(workflowRecords.status, [
                "pending",
                "active",
                "awaiting_confirmation",
                "completed",
              ]),
            ),
          ),
          db
            .select()
            .from(moderationActions)
            .where(
              and(
                eq(moderationActions.targetType, "post"),
                eq(moderationActions.actionType, "content_hide"),
                eq(moderationActions.status, "active"),
                inArray(
                  moderationActions.targetId,
                  items.map((item) => item.id),
                ),
              ),
            )
            .orderBy(desc(moderationActions.createdAt)),
        ])
      : [[], []];
    const workflowCounts = new Map<string, number>();
    workflowRows.forEach((row) =>
      workflowCounts.set(row.entityId, (workflowCounts.get(row.entityId) ?? 0) + 1),
    );
    const moderationByPost = new Map<string, ReturnType<typeof toModerationActionViewModel>>();
    moderationRows.forEach((row) => {
      if (!moderationByPost.has(row.targetId)) {
        moderationByPost.set(row.targetId, toModerationActionViewModel(row));
      }
    });
    const keyword = (search.get("q") ?? "").trim().toLocaleLowerCase("zh-CN");
    const type = search.get("type");
    const status = search.get("status");
    const filtered = items
      .map((item) => {
        const moderation = moderationByPost.get(item.id);
        return {
          ...item,
          workflowCount: workflowCounts.get(item.id) ?? 0,
          moderation: moderation
            ? {
                hidden: true,
                actionId: moderation.id,
                reason: moderation.userMessage,
                appealEligible: moderation.appealEligible,
                appealDeadline: moderation.appealDeadline,
              }
            : undefined,
        };
      })
      .filter((item) => !type || type === "all" || item.type === type)
      .filter((item) => !status || status === "all" || item.status === status)
      .filter(
        (item) =>
          !keyword ||
          `${item.title} ${item.summary} ${item.body} ${item.circle?.name ?? ""}`
            .toLocaleLowerCase("zh-CN")
            .includes(keyword),
      );
    const limit = Math.min(Math.max(Number(search.get("limit")) || 50, 1), 100);
    const offset = Math.max(Number(search.get("cursor")) || 0, 0);
    return {
      items: filtered.slice(offset, offset + limit),
      nextCursor: offset + limit < filtered.length ? String(offset + limit) : null,
      total: filtered.length,
    };
  });
}
