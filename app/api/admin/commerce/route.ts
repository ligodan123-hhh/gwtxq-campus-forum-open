import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import {
  listAdminCommerce,
  refundMockOrder,
} from "@/lib/server/commerce";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const refundSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().trim().min(8).max(500),
  idempotencyKey: z.string().trim().min(12).max(160),
});

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("order.read");
    return listAdminCommerce();
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requirePlatformCapability("order.refund");
    const input = refundSchema.parse(await request.json());
    return refundMockOrder({
      ...input,
      actorStaffId: viewer.staffAccount.id,
    });
  });
}
