import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import {
  createAnnouncementDraft,
  listAdminAnnouncements,
  transitionAnnouncement,
  updateAnnouncementDraft,
} from "@/lib/server/announcements";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const placementEnum = z.enum([
  "global_banner",
  "top_banner",
  "home_inline",
  "page_guidance",
  "modal",
  "notification_center",
]);

const contentFields = {
  title: z.string().trim().min(2).max(100),
  body: z.string().trim().min(2).max(2_000),
  kind: z.enum(["normal", "important", "required", "maintenance"]),
  audience: z.enum(["everyone", "authenticated", "verified"]),
  placements: z.array(placementEnum).min(1).max(6),
  priority: z.number().int().min(0).max(100),
  ctaLabel: z.string().trim().max(40).nullable().optional(),
  ctaPath: z.string().trim().max(200).nullable().optional(),
  dismissible: z.boolean().optional(),
  requireAck: z.boolean().optional(),
  reason: z.string().trim().min(8).max(500),
  idempotencyKey: z.string().uuid(),
};

const mutationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), ...contentFields }),
  z.object({
    action: z.literal("update"),
    id: z.string().uuid(),
    ...contentFields,
  }),
  z.object({
    action: z.literal("publish"),
    id: z.string().uuid(),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
    reason: z.string().trim().min(8).max(500),
    idempotencyKey: z.string().uuid(),
  }),
  z.object({
    action: z.enum(["pause", "resume", "withdraw", "expire"]),
    id: z.string().uuid(),
    reason: z.string().trim().min(8).max(500),
    idempotencyKey: z.string().uuid(),
  }),
]);

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("notice.manage");
    return { items: await listAdminAnnouncements() };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requirePlatformCapability("notice.manage");
    const input = mutationSchema.parse(await request.json());
    if (input.action === "create") {
      await createAnnouncementDraft({
        ...input,
        ctaLabel: input.ctaLabel ?? null,
        ctaPath: input.ctaPath ?? null,
        dismissible: input.dismissible ?? true,
        requireAck: input.requireAck ?? false,
        actorStaffId: viewer.staffAccount.id,
      });
    } else if (input.action === "update") {
      await updateAnnouncementDraft({
        ...input,
        ctaLabel: input.ctaLabel ?? null,
        ctaPath: input.ctaPath ?? null,
        dismissible: input.dismissible ?? true,
        requireAck: input.requireAck ?? false,
        actorStaffId: viewer.staffAccount.id,
      });
    } else {
      await transitionAnnouncement({
        id: input.id,
        actorStaffId: viewer.staffAccount.id,
        action: input.action,
        startsAt:
          input.action === "publish" && input.startsAt
            ? new Date(input.startsAt)
            : null,
        endsAt:
          input.action === "publish" && input.endsAt
            ? new Date(input.endsAt)
            : null,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
      });
    }
    return { items: await listAdminAnnouncements() };
  });
}
