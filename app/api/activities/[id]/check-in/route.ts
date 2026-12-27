import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { checkInActivity } from "@/lib/server/activities";
import { requirePlatformCapability } from "@/lib/server/management-authorization";
import { getDatabase } from "@/lib/server/db/client";

const checkInSchema = z.object({ userId: z.string().uuid() });

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCommunityMutation("activity.manage");
    const payload = checkInSchema.parse(await request.json());
    const isStaff = await requirePlatformCapability("report.read")
      .then(() => true)
      .catch(() => false);
    const signup = await checkInActivity(getDatabase(), {
      activityId: id,
      actorUserId: viewer.user.id,
      targetUserId: payload.userId,
      isStaff,
    });
    return { signup };
  });
}