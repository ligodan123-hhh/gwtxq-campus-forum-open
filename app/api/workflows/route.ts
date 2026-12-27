import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import {
  requireCampusMember,
  requireCommunityMutation,
} from "@/lib/server/auth/session";
import {
  createWorkflow,
  findActiveWorkflowForPost,
} from "@/lib/server/workflow-service";

const createSchema = z.object({
  postId: z.string().uuid(),
  type: z.enum(["market", "errand", "skills", "buddy", "lost"]),
  details: z
    .object({
      preferredTime: z.string().trim().max(120).optional(),
      note: z.string().trim().max(500).optional(),
      lostKind: z.enum(["claim", "clue"]).optional(),
      verification: z.string().trim().max(500).optional(),
    })
    .optional(),
  idempotencyKey: z.string().trim().min(8).max(160),
});

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const postId = new URL(request.url).searchParams.get("postId");
    if (!postId || !z.string().uuid().safeParse(postId).success) return null;
    return findActiveWorkflowForPost({
      viewerId: viewer.user.id,
      postId,
    });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("workflow.create");
    const input = createSchema.parse(await request.json());
    return createWorkflow({
      viewerId: viewer.user.id,
      viewerNickname: viewer.profile.nickname,
      ...input,
    });
  });
}
