import { z } from "zod";

import { AD_PLACEMENTS } from "@/lib/advertising";
import { ApiError, withApi } from "@/lib/server/api-response";
import {
  listAdminAdvertising,
  updateCampaignStatus,
} from "@/lib/server/advertising";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(80),
  body: z.string().trim().max(300).default(""),
  placement: z.enum(AD_PLACEMENTS),
  budgetMinor: z.number().int().min(0).max(100_000_000),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
});

const statusSchema = z.object({
  campaignId: z.string().uuid(),
  status: z.enum([
    "pending_review",
    "approved",
    "active",
    "paused",
    "ended",
    "rejected",
  ]),
  reason: z.string().trim().min(8).max(500),
});

export async function GET() {
  return withApi(async () => {
    await requirePlatformCapability("ad.review");
    return listAdminAdvertising();
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("ad.manage");
    createSchema.parse(await request.json());
    throw new ApiError(
      410,
      "standalone_ads_retired",
      "首发阶段只审核用户已有帖子推广，不创建独立广告素材。",
    );
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const input = statusSchema.parse(await request.json());
    const capability =
      input.status === "approved" || input.status === "rejected"
        ? "ad.review"
        : "ad.manage";
    const viewer = await requirePlatformCapability(capability);
    await updateCampaignStatus({
      ...input,
      actorStaffId: viewer.staffAccount.id,
    });
    return listAdminAdvertising();
  });
}
