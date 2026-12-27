import { z } from "zod";

import {
  CAMPUS_PLACE_CATEGORIES,
  type CampusPlaceCategory,
  type CampusPlaceSourceType,
} from "@/lib/campus-places";
import { withApi } from "@/lib/server/api-response";
import {
  listCampusPlaces,
  saveCampusPlace,
} from "@/lib/server/campus-places";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

const sourceTypes = ["official", "owner_confirmed", "community_operations"] as const;
const inputSchema = z.object({
  id: z.string().uuid().optional(),
  campus: z.string().trim().min(2).max(80),
  canonicalName: z.string().trim().min(1).max(80),
  aliases: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  category: z.enum(CAMPUS_PLACE_CATEGORIES),
  parentPlaceId: z.string().uuid().nullable().default(null),
  address: z.string().trim().max(200).default(""),
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(100_000),
  helpAllowed: z.boolean().default(true),
  meetingAllowed: z.boolean().default(true),
  sourceType: z.enum(sourceTypes),
  sourceNote: z.string().trim().max(300).default(""),
  reason: z.string().trim().min(4).max(300),
  idempotencyKey: z.string().uuid(),
});

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("feature.configure");
    const query = new URL(request.url).searchParams.get("q") ?? "";
    return {
      items: await listCampusPlaces({ query, includeDisabled: true }),
    };
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const staff = await requirePlatformCapability("feature.configure");
    const input = inputSchema.parse(await request.json());
    return saveCampusPlace({
      ...input,
      category: input.category as CampusPlaceCategory,
      sourceType: input.sourceType as CampusPlaceSourceType,
      actorStaffId: staff.staffAccount.id,
    });
  });
}

export const PATCH = POST;
