import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";

export async function GET() {
  return withApi(async () => {
    await requireViewer();
    return [];
  });
}

export async function POST() {
  return withApi(async () => {
    await requireViewer();
    throw new ApiError(
      410,
      "legacy_organizations_retired",
      "多人组织账号已停止创建。请注册独立普通账号，再申请校园社团、机构或服务商家认证。",
    );
  });
}
