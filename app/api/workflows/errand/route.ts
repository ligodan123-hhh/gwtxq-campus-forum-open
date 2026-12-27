import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  requireCampusMember,
  requireCommunityMutation,
} from "@/lib/server/auth/session";
import {
  actOnWorkflow,
  createWorkflow,
  findActiveWorkflowForPost,
  listWorkflowsForUser,
} from "@/lib/server/workflow-service";

const actionSchema = z.object({
  postId: z.string().uuid(),
  action: z.enum(["accept", "deliver", "confirm", "cancel"]),
});

function compatibilityItem(item: Awaited<ReturnType<typeof listWorkflowsForUser>>["items"][number]) {
  return {
    ...item,
    owner: {
      id: item.owner.userId,
      nickname: item.owner.nickname,
      initials: item.owner.initials,
    },
  };
}

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const postId = new URL(request.url).searchParams.get("postId");
    const page = await listWorkflowsForUser({ viewerId: viewer.user.id, limit: 50 });
    return page.items
      .filter(
        (item) =>
          item.entityType === "errand" && (!postId || item.post.id === postId),
      )
      .map(compatibilityItem);
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const input = actionSchema.parse(await request.json());
    const viewer = await requireCommunityMutation(
      input.action === "accept" ? "workflow.create" : "workflow.resolve",
    );
    if (input.action === "accept") {
      const workflow = await createWorkflow({
        viewerId: viewer.user.id,
        viewerNickname: viewer.profile.nickname,
        postId: input.postId,
        type: "errand",
        idempotencyKey:
          request.headers.get("idempotency-key") ??
          `legacy-errand-accept:${input.postId}:${viewer.user.id}:${crypto.randomUUID()}`,
      });
      return {
        ...workflow,
        payload: {
          ...workflow.payload,
          conversationId: workflow.conversationId,
        },
      };
    }

    const workflow = await findActiveWorkflowForPost({
      viewerId: viewer.user.id,
      postId: input.postId,
    });
    if (!workflow || workflow.entityType !== "errand") {
      throw new ApiError(409, "workflow_missing", "当前没有进行中的跑腿流程。");
    }
    const action =
      input.action === "deliver"
        ? "submit_completion"
        : input.action === "confirm"
          ? "confirm"
          : "cancel";
    return actOnWorkflow({
      viewerId: viewer.user.id,
      viewerNickname: viewer.profile.nickname,
      workflowId: workflow.id,
      action,
      reason: action === "cancel" ? "通过旧版入口退出任务" : undefined,
      idempotencyKey: `legacy-errand:${workflow.id}:${action}:${workflow.version}`,
    });
  });
}
