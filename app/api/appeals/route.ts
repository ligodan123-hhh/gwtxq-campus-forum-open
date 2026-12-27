import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { submitModerationAppeal } from "@/lib/server/moderation-service";

const schema = z.object({
  actionId: z.string().uuid(),
  statement: z.string().trim().min(20).max(1000),
  idempotencyKey: z.string().min(8).max(120),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = schema.parse(await request.json());
    return submitModerationAppeal({
      actionId: input.actionId,
      appellantId: viewer.user.id,
      statement: input.statement,
      idempotencyKey: input.idempotencyKey,
    });
  });
}
