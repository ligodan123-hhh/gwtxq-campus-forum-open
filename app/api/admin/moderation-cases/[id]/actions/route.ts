import { z } from "zod";

import {
  MODERATION_REASON_CODES,
  type ModerationActionType,
} from "@/lib/moderation";
import { withApi } from "@/lib/server/api-response";
import type { ManagementCapability } from "@/lib/management";
import { applyModerationAction } from "@/lib/server/moderation-service";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const actionTypes = [
  "content_hide",
  "content_remove",
  "user_warning",
  "posting_restrict",
  "dm_restrict",
  "account_suspend",
  "circle_freeze",
  "organization_freeze",
] as const;

const schema = z.object({
  expectedVersion: z.number().int().positive(),
  actionType: z.enum(actionTypes),
  reasonCode: z.enum(MODERATION_REASON_CODES),
  userMessage: z.string().trim().min(10).max(500),
  internalNote: z.string().trim().max(1000).default(""),
  expiresAt: z.string().datetime().nullable().default(null),
  idempotencyKey: z.string().min(8).max(120),
});

const actionCapability: Record<
  (typeof actionTypes)[number],
  ManagementCapability
> = {
  content_hide: "content.hide",
  content_remove: "content.delete",
  user_warning: "user.warn",
  posting_restrict: "user.suspend",
  dm_restrict: "user.suspend",
  account_suspend: "user.suspend",
  circle_freeze: "circle.manage",
  organization_freeze: "platform.admin",
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const input = schema.parse(await request.json());
    const staff = await requirePlatformCapability(
      actionCapability[input.actionType],
    );
    const canOverrideAssignment = staff.staffAccount.role === "owner";
    const { id } = await params;
    return applyModerationAction({
      caseId: id,
      expectedVersion: input.expectedVersion,
      actionType: input.actionType,
      reasonCode: input.reasonCode,
      userMessage: input.userMessage,
      internalNote: input.internalNote,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      actorId: staff.staffAccount.id,
      actorRole: staff.staffAccount.role,
      canOverrideAssignment,
      idempotencyKey: input.idempotencyKey,
    });
  });
}
