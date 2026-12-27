import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import {
  adminGetFeedback,
  adminUpdateFeedback,
} from "@/lib/server/feedback";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("note"),
    note: z.string().trim().min(2).max(2000),
    idempotencyKey: z.string().uuid(),
  }),
  z.object({
    action: z.literal("reply"),
    reply: z.string().trim().min(2).max(2000),
    idempotencyKey: z.string().uuid(),
  }),
  z.object({
    action: z.literal("status"),
    status: z.enum(["open", "in_progress", "resolved"]),
    idempotencyKey: z.string().uuid(),
  }),
  z.object({
    action: z.literal("priority"),
    priority: z.enum(["low", "normal", "high"]),
    idempotencyKey: z.string().uuid(),
  }),
  z.object({
    action: z.literal("assign"),
    assigneeStaffId: z.string().uuid().nullable(),
    idempotencyKey: z.string().uuid(),
  }),
]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    await requirePlatformCapability("feedback.read");
    const { id } = await context.params;
    const item = await adminGetFeedback(id);
    if (!item) return { item: null };
    return { item };
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requirePlatformCapability("feedback.manage");
    const { id } = await context.params;
    const input = updateSchema.parse(await request.json());
    const item = await adminUpdateFeedback({
      feedbackId: id,
      actorStaffId: viewer.staffAccount.id,
      action: input.action,
      note: input.action === "note" ? input.note : null,
      reply: input.action === "reply" ? input.reply : null,
      status: input.action === "status" ? input.status : null,
      priority: input.action === "priority" ? input.priority : null,
      assigneeStaffId:
        input.action === "assign" ? input.assigneeStaffId : null,
      idempotencyKey: input.idempotencyKey,
    });
    return { item };
  });
}
