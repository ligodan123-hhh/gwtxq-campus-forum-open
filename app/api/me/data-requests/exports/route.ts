import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { requestDataExport } from "@/lib/server/account-data-requests";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";

const schema = z.object({ idempotencyKey: z.string().uuid() });

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = schema.parse(await request.json());
    await enforceRateLimit({
      key: `data-export:${viewer.user.id}:${requestIp(request)}`,
      limit: 3,
      windowMs: 24 * 60 * 60 * 1_000,
      message: "数据导出请求过于频繁，请稍后再试。",
    });
    const result = await requestDataExport({
      userId: viewer.user.id,
      idempotencyKey: input.idempotencyKey,
    });
    return { id: result.id, status: result.status };
  });
}
