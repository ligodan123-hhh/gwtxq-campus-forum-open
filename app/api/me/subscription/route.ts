import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import {
  cancelMembershipRenewal,
  getUserMembershipSubscriptions,
} from "@/lib/server/commerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  action: z.literal("cancel_renewal"),
  subscriptionId: z.string().uuid(),
  reason: z.string().trim().min(4).max(200),
  idempotencyKey: z.string().uuid(),
});

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return { items: await getUserMembershipSubscriptions(viewer.user.id) };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = schema.parse(await request.json());
    return {
      items: await cancelMembershipRenewal({
        userId: viewer.user.id,
        subscriptionId: input.subscriptionId,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
      }),
    };
  });
}
