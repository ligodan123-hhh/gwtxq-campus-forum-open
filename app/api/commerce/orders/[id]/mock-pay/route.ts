import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { completeMockPayment } from "@/lib/server/commerce";
import { requireViewer } from "@/lib/server/auth/session";

const inputSchema = z.object({
  idempotencyKey: z.string().trim().min(12).max(160),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const { id } = await context.params;
    const input = inputSchema.parse(await request.json());
    return completeMockPayment({
      orderId: z.string().uuid().parse(id),
      userId: viewer.user.id,
      idempotencyKey: input.idempotencyKey,
    });
  });
}
