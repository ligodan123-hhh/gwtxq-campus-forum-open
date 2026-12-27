import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { transitionCircleLifecycle } from "@/lib/server/circle-lifecycle";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const schema = z.object({
  action: z.enum(["archive", "restore"]),
  reason: z.string().trim().min(10).max(500),
  idempotencyKey: z.string().trim().min(8).max(160),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const input = schema.parse(await request.json());
    const capability =
      input.action === "archive" ? "circle.archive" : "circle.restore";
    const staff = await requirePlatformCapability(capability);
    const { id } = await params;
    const result = await transitionCircleLifecycle({
      circleId: id,
      action: input.action,
      actor: { kind: "staff", id: staff.staffAccount.id },
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    });
    return {
      id: result.id,
      lifecycleStatus: result.lifecycleStatus,
      archivedAt: result.archivedAt?.toISOString() ?? null,
      changed: result.changed,
    };
  });
}
