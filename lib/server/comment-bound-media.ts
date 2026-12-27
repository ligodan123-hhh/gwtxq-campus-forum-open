import { z } from "zod";
import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";

/**
 * The expected ID is a concurrency assertion, never an authentication source.
 * The actual viewer still comes exclusively from the request's session.
 */
export async function withCommentBoundAccount(
  request: Request,
  handler: (request: Request) => Promise<Response>,
  options: { requireCommentPurpose?: boolean } = {},
): Promise<Response> {
  const check = await withApi(async () => {
    const viewer = await requireViewer();
    const expected = z.string().uuid().safeParse(request.headers.get("x-gwtxq-expected-account"));
    if (!expected.success) throw new ApiError(400, "account_binding_required", "无法确认评论图片所属账号。");
    if (expected.data.toLowerCase() !== viewer.user.id.toLowerCase()) {
      throw new ApiError(409, "account_changed", "登录账号已变化，请重新打开页面后重试。");
    }
    if (options.requireCommentPurpose) {
      const payload = await request.clone().json().catch(() => null);
      if (!z.object({ purpose: z.literal("comment") }).safeParse(payload).success) {
        throw new ApiError(400, "invalid_media_purpose", "此入口仅支持评论图片。");
      }
    }
    return true;
  });
  if (!check.ok) return check;
  // The request Cookie/Bearer is immutable during this handler invocation;
  // the original endpoint still performs all of its usual capability checks.
  return handler(request);
}
