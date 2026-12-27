import { eq } from "drizzle-orm";
import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation, requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { blocks, profiles } from "@/lib/server/db/schema";
import { mutatePersonRelationship } from "@/lib/server/relationship-service";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const rows = await getDatabase().select({ userId: profiles.userId, nickname: profiles.nickname, initials: profiles.initials }).from(blocks).innerJoin(profiles, eq(profiles.userId, blocks.blockedId)).where(eq(blocks.blockerId, viewer.user.id));
    return rows;
  });
}

export async function DELETE(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("social.interact");
    const { userId } = z.object({ userId: z.string().uuid() }).parse(await request.json());
    await mutatePersonRelationship({ viewerId: viewer.user.id, targetUserId: userId, action: "unblock" });
    return { userId };
  });
}
