import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { actOnWorkflow } from "@/lib/server/workflow-service";

const schema = z.object({
  action: z.enum([
    "accept",
    "reject",
    "handoff",
    "submit_completion",
    "confirm",
    "confirm_clue",
    "end",
    "decline",
    "leave",
    "cancel",
  ]),
  reason: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().min(8).max(160),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("workflow.resolve");
    const { id } = await params;
    const input = schema.parse(await request.json());
    return actOnWorkflow({
      viewerId: viewer.user.id,
      viewerNickname: viewer.profile.nickname,
      workflowId: id,
      ...input,
    });
  });
}
