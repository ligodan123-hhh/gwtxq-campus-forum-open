import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import {
  cancelPromotion,
  createPromotionDraft,
  listUserPromotions,
  submitPromotion,
} from "@/lib/server/promotions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createSchema = z.object({
  postId: z.string().uuid(),
  requestedImpressions: z.enum(["500", "2000", "10000"]).transform(Number),
  targeting: z
    .object({
      campus: z.string().trim().max(60).optional(),
      topics: z.array(z.string().trim().min(1).max(30)).max(5).default([]),
      interests: z.array(z.string().trim().min(1).max(30)).max(5).default([]),
    })
    .default({ topics: [], interests: [] }),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
  idempotencyKey: z.string().trim().min(12).max(160),
});

const actionSchema = z.object({
  promotionOrderId: z.string().uuid(),
  action: z.enum(["submit", "cancel"]),
});

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return listUserPromotions(viewer.user.id);
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    return createPromotionDraft({
      userId: viewer.user.id,
      ...createSchema.parse(await request.json()),
    });
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = actionSchema.parse(await request.json());
    return input.action === "submit"
      ? submitPromotion({
          userId: viewer.user.id,
          promotionOrderId: input.promotionOrderId,
        })
      : cancelPromotion({
          userId: viewer.user.id,
          promotionOrderId: input.promotionOrderId,
        });
  });
}
