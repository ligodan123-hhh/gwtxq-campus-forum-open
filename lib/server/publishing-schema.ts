import { z } from "zod";
import { sanitizeMarketFeatureData } from "@/lib/market-pricing";

export const draftInputSchema = z.object({
  clientDraftId: z.string().uuid().optional(),
  type: z.enum([
    "daily",
    "circle",
    "market",
    "errand",
    "skills",
    "buddy",
    "lost",
    "treehole",
  ]),
  actingAccountId: z.string().uuid().nullable().optional(),
  title: z.string().max(100).default(""),
  body: z.string().max(20_000).default(""),
  tags: z.array(z.string().max(30)).max(10).default([]),
  mediaIds: z.array(z.string().uuid()).max(9).default([]),
  coverMediaId: z.string().uuid().nullable().default(null),
  campusPlaceId: z.string().uuid().nullable().default(null),
  locationLabel: z.string().max(80).default(""),
  visibility: z.enum(["public", "followers", "private"]).default("public"),
  commentPermission: z.enum(["everyone", "contacts", "off"]).default("everyone"),
  contentDisclosure: z
    .enum(["original", "repost", "ai_assisted", "ai_generated"])
    .default("original"),
  sourceNote: z.string().max(500).default(""),
  scheduledAt: z.string().datetime({ offset: true }).nullable().default(null),
  coauthorAccountIds: z.array(z.string().uuid()).max(3).default([]),
  circleId: z.string().uuid().nullable().optional(),
  organizationId: z.string().uuid().nullable().optional(),
  featureData: z.record(z.string(), z.unknown()).default({}),
}).transform((input) => ({
  ...input,
  featureData: sanitizeMarketFeatureData(input.type, input.featureData),
}));
