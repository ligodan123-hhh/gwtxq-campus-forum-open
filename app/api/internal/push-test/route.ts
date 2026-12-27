import { z } from "zod";

import { withApi, ApiError } from "@/lib/server/api-response";
import { authorizeInternalJob } from "@/lib/server/internal-jobs";
import { getDatabase } from "@/lib/server/db/client";
import { users, profiles } from "@/lib/server/db/schema";
import { eq } from "drizzle-orm";
import { deliverPushToUser } from "@/lib/server/push/sender";

export const dynamic = "force-dynamic";

/**
 * Internal push smoke test (C3).
 *
 * Until the Owner supplies FCM credentials there is no way to prove the real
 * delivery path end-to-end, and `PUSH_ENABLED=false` deliberately turns every
 * send into a log line. This endpoint makes the last verification step one
 * `curl`: it resolves a recipient by id or handle, calls the same
 * `deliverPushToUser` used by like / comment / DM notifications, and returns the
 * delivery summary (requested / sent / skipped / invalid tokens / disabled).
 *
 * Secret-guarded like every other internal job (Bearer CRON_SECRET, ≥32 chars);
 * it never returns push tokens, only counts.
 */

const bodySchema = z
  .object({
    handle: z.string().trim().min(1).max(60).optional(),
    userId: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(120).default("校园同学圈推送自检"),
    body: z.string().trim().max(300).default("收到这条通知说明系统推送链路已打通。"),
  })
  .refine((value) => Boolean(value.handle || value.userId), {
    message: "handle 或 userId 至少提供一个。",
  });

export async function POST(request: Request) {
  return withApi(async () => {
    authorizeInternalJob(request);
    const input = bodySchema.parse(await request.json().catch(() => ({})));

    const db = getDatabase();
    const [recipient] = await db
      .select({ id: users.id, handle: users.handle, nickname: profiles.nickname })
      .from(users)
      .leftJoin(profiles, eq(profiles.userId, users.id))
      .where(input.userId ? eq(users.id, input.userId) : eq(users.handle, input.handle as string))
      .limit(1);
    if (!recipient) {
      throw new ApiError(404, "push_recipient_not_found", "没有找到这个收件人。");
    }

    const result = await deliverPushToUser(recipient.id, {
      title: input.title,
      body: input.body,
      category: "system",
    });

    return {
      recipient: { id: recipient.id, handle: recipient.handle, nickname: recipient.nickname },
      delivered: {
        requested: result.requested,
        sent: result.sent,
        skipped: result.skipped,
        invalidTokens: result.invalidTokens.length,
        disabled: result.disabled,
      },
      hint: result.disabled
        ? "PUSH_ENABLED 未开启，本次只写了日志。取得凭据后设为 true 再试。"
        : result.requested === 0
          ? "该账号没有已注册的推送令牌：请先在设备上登录并允许通知。"
          : result.sent === 0
            ? "已请求发送但没有成功的票据：检查 Expo 项目是否上传了 FCM v1 凭据，以及 EXPO_ACCESS_TOKEN。"
            : "已向 Expo 推送服务提交成功，请查看设备通知栏。",
    };
  });
}