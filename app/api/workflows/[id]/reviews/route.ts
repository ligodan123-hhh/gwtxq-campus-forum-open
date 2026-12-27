import { and, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { auditStatusForRisk } from "@/lib/server/automated-moderation";
import { requireCampusMember } from "@/lib/server/auth/session";
import { evaluateBadgesForUser } from "@/lib/server/badge-engine";
import { evaluateContentRiskWithActiveRules } from "@/lib/server/content-risk";
import { getDatabase } from "@/lib/server/db/client";
import { contentRiskUserMessage } from "@/lib/content-risk";
import { reviews, workflowRecords } from "@/lib/server/db/schema";

const schema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(500).default(""),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id } = await params;
    const input = schema.parse(await request.json());
    const db = getDatabase();
    const [workflow] = await db
      .select()
      .from(workflowRecords)
      .where(
        and(
          eq(workflowRecords.id, id),
          eq(workflowRecords.status, "completed"),
          inArray(workflowRecords.entityType, ["market", "errand", "skills"]),
          or(
            eq(workflowRecords.ownerId, viewer.user.id),
            eq(workflowRecords.participantId, viewer.user.id),
          ),
        ),
      )
      .limit(1);
    if (!workflow || !workflow.participantId)
      throw new ApiError(404, "not_found", "已完成流程不存在。");
    if (workflow.entityType === "market") {
      throw new ApiError(
        410,
        "market_review_retired",
        "闲置流转不再收集星级评价，双方确认完成次数会继续计入可信记录。",
      );
    }
    const revieweeId =
      workflow.ownerId === viewer.user.id
        ? workflow.participantId
        : workflow.ownerId;
    const risk = input.body
      ? await evaluateContentRiskWithActiveRules(
          { body: input.body },
          { authorId: viewer.user.id, targetType: "comment" },
        )
      : null;
    if (risk?.riskLevel === "HIGH")
      throw new ApiError(422, "content_blocked", contentRiskUserMessage("comment"));
    const [created] = await db
      .insert(reviews)
      .values({
        entityType: workflow.entityType,
        entityId: workflow.id,
        reviewerId: viewer.user.id,
        revieweeId,
        rating: input.rating,
        body: input.body,
        auditStatus: risk ? auditStatusForRisk(risk.riskLevel) : "approved",
      })
      .onConflictDoNothing()
      .returning();
    if (!created)
      throw new ApiError(409, "already_reviewed", "你已经评价过这次流程。");
    await evaluateBadgesForUser(revieweeId);
    return created;
  });
}
