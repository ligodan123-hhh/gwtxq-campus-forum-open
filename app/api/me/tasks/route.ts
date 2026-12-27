import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { listWorkflowsForUser } from "@/lib/server/workflow-service";

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const params = new URL(request.url).searchParams;
    const limit = z.coerce.number().int().min(1).max(50).catch(30).parse(params.get("limit") ?? 30);
    const cursor = params.get("cursor");
    const postId = z.string().uuid().optional().parse(params.get("postId") ?? undefined);
    return listWorkflowsForUser({ viewerId: viewer.user.id, limit, cursor, postId });
  });
}
