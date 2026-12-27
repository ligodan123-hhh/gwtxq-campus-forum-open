import { and, eq } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { blocks } from "@/lib/server/db/schema";
import { mutatePersonRelationship } from "@/lib/server/relationship-service";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("social.interact");
    const { id } = await params;
    const [existing] = await getDatabase()
      .select({ id: blocks.blockedId })
      .from(blocks)
      .where(and(eq(blocks.blockerId, viewer.user.id), eq(blocks.blockedId, id)))
      .limit(1);
    return mutatePersonRelationship({
      viewerId: viewer.user.id,
      targetUserId: id,
      action: existing ? "unblock" : "block",
    });
  });
}
