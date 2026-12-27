import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    await requireViewer();
    await params;
    throw new ApiError(
      410,
      "organization_promotion_retired",
      "旧组织推广入口已停用，请使用普通账号的帖子推广中心。",
    );
  });
}
