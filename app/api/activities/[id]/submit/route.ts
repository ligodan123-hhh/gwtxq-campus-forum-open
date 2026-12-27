import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { resolveActivityPhase, submitActivity } from "@/lib/server/activities";
import { getDatabase } from "@/lib/server/db/client";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCommunityMutation("activity.publish");
    const updated = await submitActivity(getDatabase(), {
      activityId: id,
      organizerUserId: viewer.user.id,
    });
    return {
      activity: { ...updated, phase: resolveActivityPhase(updated, new Date()) },
    };
  });
}