import { sql } from "drizzle-orm";
import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { activityMinuteBuckets } from "@/lib/server/db/schema";
import { evaluateBadgesForUser } from "@/lib/server/badge-engine";

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { activeSeconds } = z
      .object({ activeSeconds: z.number().int().min(1).max(60) })
      .parse(await request.json());
    const now = new Date();
    const minute = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        now.getUTCHours(),
        now.getUTCMinutes(),
      ),
    );
    await getDatabase()
      .insert(activityMinuteBuckets)
      .values({ userId: viewer.user.id, minute, activeSeconds })
      .onConflictDoUpdate({
        target: [activityMinuteBuckets.userId, activityMinuteBuckets.minute],
        set: {
          activeSeconds: sql`greatest(${activityMinuteBuckets.activeSeconds}, excluded.active_seconds)`,
        },
      });
    await evaluateBadgesForUser(viewer.user.id);
    return { recorded: true, minute: minute.toISOString() };
  });
}
