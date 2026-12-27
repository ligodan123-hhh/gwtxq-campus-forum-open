import { ApiError, withApi } from "@/lib/server/api-response";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

async function retiredStaffRoleEndpoint() {
  await requirePlatformCapability("platform.admin");
  throw new ApiError(
    410,
    "staff_roles_retired",
    "旧社区工作人员角色接口已停用，请使用独立后台账号管理。",
  );
}

export async function GET() {
  return withApi(retiredStaffRoleEndpoint);
}

export async function POST() {
  return withApi(retiredStaffRoleEndpoint);
}
