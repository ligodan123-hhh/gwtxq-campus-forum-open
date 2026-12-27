import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCommunityMutation } from "@/lib/server/auth/session";
import { mutateAccountRelationship } from "@/lib/server/community-accounts";

const schema = z.object({
  actingAccountId: z.string().uuid().nullable().optional(),
  action: z.enum(["follow", "unfollow", "block", "unblock"]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("social.interact");
    const { id } = await params;
    const input = schema.parse(await request.json());
    return mutateAccountRelationship({
      viewerId: viewer.user.id,
      actingAccountId: input.actingAccountId,
      targetAccountId: id,
      action: input.action,
    });
  });
}
