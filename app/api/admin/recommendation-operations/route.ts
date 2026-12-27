import { desc, eq } from "drizzle-orm";
import { z } from "zod";

import {
  recommendationParametersSchema,
  recommendationWeightsSchema,
} from "@/lib/recommendation-config";
import { withApi } from "@/lib/server/api-response";
import { getDatabase } from "@/lib/server/db/client";
import {
  feedSessionItems,
  feedSessions,
} from "@/lib/server/db/schema";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import {
  getActiveRecommendationConfiguration,
  listRecommendationConfigurations,
  saveRecommendationConfiguration,
} from "@/lib/server/recommendation-config";

const updateSchema = z.object({
  mode: z.enum(["update", "restore_default", "rollback"]),
  weights: recommendationWeightsSchema.partial().optional(),
  parameters: recommendationParametersSchema.partial().optional(),
  rollbackVersion: z.number().int().positive().optional(),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("feature.configure");
    const postId = new URL(request.url).searchParams.get("postId");
    const [active, history, explanation] = await Promise.all([
      getActiveRecommendationConfiguration(),
      listRecommendationConfigurations(),
      postId
        ? getDatabase()
            .select({
              postId: feedSessionItems.postId,
              score: feedSessionItems.score,
              strategy: feedSessionItems.strategy,
              configurationVersion: feedSessionItems.configurationVersion,
              explanation: feedSessionItems.scoreExplanation,
              createdAt: feedSessions.createdAt,
            })
            .from(feedSessionItems)
            .innerJoin(
              feedSessions,
              eq(feedSessions.id, feedSessionItems.sessionId),
            )
            .where(eq(feedSessionItems.postId, z.string().uuid().parse(postId)))
            .orderBy(desc(feedSessions.createdAt))
            .limit(1)
        : Promise.resolve([]),
    ]);
    return {
      active,
      history,
      explanation: explanation[0]
        ? {
            ...explanation[0],
            score: explanation[0].score / 1000,
            createdAt: explanation[0].createdAt.toISOString(),
          }
        : null,
    };
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requirePlatformCapability("feature.configure");
    const input = updateSchema.parse(await request.json());
    return saveRecommendationConfiguration({
      ...input,
      actorStaffId: actor.staffAccount.id,
    });
  });
}
