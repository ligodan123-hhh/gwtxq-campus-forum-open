import { BADGE_DEFINITION_MAP } from "@/lib/badges";
import type { GrowthMutationFeedback } from "@/lib/growth-feedback";
import { readGrowth } from "@/lib/server/growth";
import { getDatabase } from "@/lib/server/db/client";
import { userGrowthSummaries } from "@/lib/server/db/schema";
import { eq } from "drizzle-orm";

export async function readGrowthScore(userId: string) {
  const [row] = await getDatabase()
    .select({ score: userGrowthSummaries.score })
    .from(userGrowthSummaries)
    .where(eq(userGrowthSummaries.userId, userId))
    .limit(1);
  return Math.max(0, row?.score ?? 0);
}

export async function createGrowthMutationFeedback(input: {
  userId: string;
  scoreBefore: number;
  newlyUnlocked: Array<{ badgeId: string; level: number }>;
  confirmation?: GrowthMutationFeedback["confirmation"];
}): Promise<GrowthMutationFeedback> {
  const progressChanges = (await readGrowth(input.userId)).summary;
  return {
    growthDelta: Math.max(0, progressChanges.score - input.scoreBefore),
    progressChanges,
    newlyUnlocked: input.newlyUnlocked.map((unlock) => {
      const definition = BADGE_DEFINITION_MAP.get(unlock.badgeId);
      const tier = definition?.tiers.find((item) => item.level === unlock.level);
      return {
        ...unlock,
        name: definition?.name ?? "成长徽章",
        label: tier?.label ?? `Lv.${unlock.level}`,
      };
    }),
    confirmation: input.confirmation,
  };
}
