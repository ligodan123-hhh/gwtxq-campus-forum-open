import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { validateCircleCandidate } from "@/lib/circle-governance";
import { getDatabase } from "@/lib/server/db/client";
import { circles } from "@/lib/server/db/schema";

const schema = z.object({
  name: z.string().trim().max(40),
  category: z.string().trim().max(30).default(""),
  description: z.string().trim().max(1_000).default(""),
  tags: z.array(z.string().trim().max(30)).max(10).default([]),
});

export async function POST(request: Request) {
  return withApi(async () => {
    await requireCampusMember();
    const input = schema.parse(await request.json());
    if (!input.name)
      return {
        allowed: false,
        code: "duplicate" as const,
        message: "先填写圈子名称，我们会帮你检查是否已有相似主题。",
      };
    const existing = await getDatabase()
      .select({
        name: circles.name,
        slug: circles.slug,
        category: circles.category,
        lifecycleStatus: circles.lifecycleStatus,
      })
      .from(circles);
    return validateCircleCandidate(
      input,
      existing.filter((circle) => circle.lifecycleStatus === "active"),
    );
  });
}
