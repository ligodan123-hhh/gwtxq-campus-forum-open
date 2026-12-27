import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { verifyPassword } from "@/lib/server/auth/password";
import { requireViewer } from "@/lib/server/auth/session";
import {
  cancelAccountDeletion,
  requestAccountDeletion,
} from "@/lib/server/account-data-requests";
import { enforceRateLimit, requestIp } from "@/lib/server/rate-limit";

const schema = z.object({
  action: z.enum(["request", "cancel"]),
  currentPassword: z.string().min(1).max(256),
  idempotencyKey: z.string().uuid(),
  // 注销时公开内容如何处置：keep=图片与文字都保留、作者匿名化（默认）；
  // delete=图片从内容中摘除并物理删除、文字与评论区保留。
  mediaPolicy: z.enum(["keep", "delete"]).default("keep"),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = schema.parse(await request.json());
    await enforceRateLimit({
      key: `account-deletion:${viewer.user.id}:${requestIp(request)}`,
      limit: 6,
      windowMs: 60 * 60 * 1_000,
      message: "账号注销验证过于频繁，请稍后再试。",
    });
    if (!(await verifyPassword(input.currentPassword, viewer.user.passwordHash))) {
      throw new ApiError(401, "invalid_password", "当前密码不正确。");
    }
    if (input.action === "cancel") {
      const id = await cancelAccountDeletion({
        userId: viewer.user.id,
        idempotencyKey: input.idempotencyKey,
      });
      return { id, status: "cancelled" };
    }
    const result = await requestAccountDeletion({
      userId: viewer.user.id,
      idempotencyKey: input.idempotencyKey,
      mediaPolicy: input.mediaPolicy,
    });
    return { id: result.id, status: result.status, mediaPolicy: result.mediaPolicy, dueAt: result.dueAt.toISOString() };
  });
}
