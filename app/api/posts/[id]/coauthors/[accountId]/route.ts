import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  communityAccounts,
  postCoauthors,
  posts,
} from "@/lib/server/db/schema";

const schema = z.object({
  action: z.enum(["accept", "decline", "leave", "cancel"]),
});

export async function PATCH(
  request: Request,
  {
    params,
  }: { params: Promise<{ id: string; accountId: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("content.edit");
    const { id, accountId } = await params;
    const input = schema.parse(await request.json());
    const db = getDatabase();
    const [row] = await db
      .select({
        invitation: postCoauthors,
        authorId: posts.authorId,
        accountUserId: communityAccounts.userId,
      })
      .from(postCoauthors)
      .innerJoin(posts, eq(posts.id, postCoauthors.postId))
      .innerJoin(
        communityAccounts,
        eq(communityAccounts.id, postCoauthors.accountId),
      )
      .where(
        and(
          eq(postCoauthors.postId, id),
          eq(postCoauthors.accountId, accountId),
        ),
      )
      .limit(1);
    if (!row)
      throw new ApiError(404, "coauthor_invitation_not_found", "共同创作邀请不存在。");

    const isInvitee = row.accountUserId === viewer.user.id;
    const isAuthor = row.authorId === viewer.user.id;
    if (
      ((input.action === "accept" || input.action === "decline" || input.action === "leave") &&
        !isInvitee) ||
      (input.action === "cancel" && !isAuthor)
    )
      throw new ApiError(403, "coauthor_action_forbidden", "没有权限执行该共同创作操作。");
    if (
      (input.action === "accept" || input.action === "decline") &&
      row.invitation.status !== "pending"
    )
      throw new ApiError(409, "coauthor_invitation_resolved", "该邀请已经处理。");
    if (input.action === "leave" && row.invitation.status !== "accepted")
      throw new ApiError(409, "coauthor_not_accepted", "尚未接受共同创作邀请。");

    const status =
      input.action === "accept"
        ? "accepted"
        : input.action === "decline"
          ? "declined"
          : input.action === "leave"
            ? "left"
            : "cancelled";
    const [updated] = await db
      .update(postCoauthors)
      .set({
        status,
        respondedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(postCoauthors.postId, id),
          eq(postCoauthors.accountId, accountId),
        ),
      )
      .returning();
    return updated;
  });
}
