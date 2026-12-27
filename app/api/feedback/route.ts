import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { createFeedback } from "@/lib/server/feedback";

export const runtime = "nodejs";

const createSchema = z.object({
  category: z.enum(["bug", "ux", "suggestion", "content", "other"]),
  body: z.string().trim().min(10).max(2000),
  path: z.string().trim().max(300).nullable().optional(),
  mediaKey: z.string().trim().max(300).nullable().optional(),
  context: z
    .object({
      platform: z.string().max(80).optional(),
      viewport: z.string().max(80).optional(),
      language: z.string().max(40).optional(),
    })
    .partial()
    .optional(),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = createSchema.parse(await request.json());

    const userAgent = request.headers.get("user-agent") ?? "";
    const context: Record<string, string> = {};
    if (input.context?.platform) context.platform = input.context.platform;
    if (input.context?.viewport) context.viewport = input.context.viewport;
    if (input.context?.language) context.language = input.context.language;
    if (userAgent) context.userAgent = userAgent.slice(0, 300);

    const result = await createFeedback({
      userId: viewer.user.id,
      category: input.category,
      body: input.body,
      path: input.path ?? null,
      release: process.env.APP_RELEASE?.trim() || "local-development",
      context,
      mediaKey: input.mediaKey ?? null,
    });
    return { ok: true, id: result.id };
  });
}
