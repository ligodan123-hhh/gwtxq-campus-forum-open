import { z } from "zod";

import { COMMERCE_PRODUCT_CODES } from "@/lib/commerce";
import { withApi } from "@/lib/server/api-response";
import {
  createCommerceOrder,
  listUserOrders,
} from "@/lib/server/commerce";
import { requireViewer } from "@/lib/server/auth/session";

const createSchema = z.object({
  productCode: z.enum(COMMERCE_PRODUCT_CODES),
  idempotencyKey: z.string().trim().min(12).max(160),
});

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return { items: await listUserOrders(viewer.user.id) };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = createSchema.parse(await request.json());
    return createCommerceOrder({
      userId: viewer.user.id,
      ...input,
    });
  });
}
