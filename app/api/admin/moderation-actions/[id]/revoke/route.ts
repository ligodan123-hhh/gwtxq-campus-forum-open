import { eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import type { ManagementCapability } from "@/lib/management";
import { getDatabase } from "@/lib/server/db/client";
import { moderationActions } from "@/lib/server/db/schema";
import { revokeModerationAction } from "@/lib/server/moderation-service";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const schema = z.object({ reason: z.string().trim().min(10).max(500) });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const { id } = await params;
    const input = schema.parse(await request.json());
    const [action] = await getDatabase()
      .select()
      .from(moderationActions)
      .where(eq(moderationActions.id, id))
      .limit(1);
    if (!action) throw new ApiError(404, "not_found", "治理处置不存在。");
    const capabilityByAction: Record<string, ManagementCapability> = {
      content_hide: "content.hide",
      content_remove: "content.delete",
      user_warning: "user.warn",
      posting_restrict: "user.suspend",
      dm_restrict: "user.suspend",
      account_suspend: "user.suspend",
      circle_freeze: "circle.manage",
      organization_freeze: "platform.admin",
    };
    const staff = await requirePlatformCapability(
      capabilityByAction[action.actionType] ?? "platform.admin",
    );
    return revokeModerationAction({
      actionId: id,
      actorId: staff.staffAccount.id,
      reason: input.reason,
    });
  });
}
