import { and, eq } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { follows } from "@/lib/server/db/schema";
import { mutatePersonRelationship } from "@/lib/server/relationship-service";
import { z } from "zod";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("social.interact");
    const { id } = await params;
    const [existing] = await getDatabase()
      .select({ id: follows.followedId })
      .from(follows)
      .where(and(eq(follows.followerId, viewer.user.id), eq(follows.followedId, id)))
      .limit(1);
    const parsed = z
      .object({ action: z.enum(["follow", "unfollow"]) })
      .safeParse(await request.json().catch(() => null));
    const action = parsed.success
      ? parsed.data.action
      : existing
        ? "unfollow"
        : "follow";
    return mutatePersonRelationship({
      viewerId: viewer.user.id,
      targetUserId: id,
      action,
      actorNickname: viewer.profile.nickname,
    });
  });
}
