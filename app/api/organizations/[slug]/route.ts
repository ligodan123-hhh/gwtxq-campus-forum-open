import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    await requireViewer();
    await params;
    throw new ApiError(410, "legacy_organizations_retired", "旧组织账号仅保留迁移审计数据。");
  });
}

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    await requireViewer();
    await params;
    throw new ApiError(410, "legacy_organizations_read_only", "旧组织账号已转为只读，不再接受资料修改。");
  });
}
