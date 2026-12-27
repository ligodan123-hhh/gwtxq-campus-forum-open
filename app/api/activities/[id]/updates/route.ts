import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { addActivityUpdate } from "@/lib/server/activities";
import { getDatabase } from "@/lib/server/db/client";

const updateSchema = z.object({
  body: z.string().trim().min(1).max(1_000),
  kind: z.enum(["change", "reminder", "cancel", "recap"]).optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCommunityMutation("activity.manage");
    const payload = updateSchema.parse(await request.json());
    const created = await addActivityUpdate(getDatabase(), {
      activityId: id,
      actorUserId: viewer.user.id,
      body: payload.body,
      kind: payload.kind,
    });
    return { update: created };
  });
}