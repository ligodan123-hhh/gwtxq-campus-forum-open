import { ApiError } from "@/lib/server/api-response";
import { requireStaffSessionViewer } from "@/lib/server/auth/session";

export type StaffAccountRole = "owner" | "reviewer";

export function staffAdminReturnTo(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/admin")) return "/admin";
  const url = new URL(value, "https://staff.invalid");
  if (
    url.origin !== "https://staff.invalid" ||
    !(url.pathname === "/admin" || url.pathname.startsWith("/admin/")) ||
    ["/admin/login", "/admin/password", "/admin/mfa", "/admin/reauth"].some(
      (path) => url.pathname === path || url.pathname.startsWith(`${path}/`),
    )
  ) return "/admin";
  return `${url.pathname}${url.search}${url.hash}`;
}

export async function requireStaff(
  allowed: StaffAccountRole[] = ["owner", "reviewer"],
) {
  const viewer = await requireStaffSessionViewer();
  if (viewer.staffAccount.requiresPasswordReset) {
    throw new ApiError(
      403,
      "staff_password_reset_required",
      "首次登录必须先修改后台临时密码。",
    );
  }
  if (!viewer.mfaVerifiedAt) {
    throw new ApiError(
      403,
      "staff_mfa_required",
      "请重新登录并完成后台双重验证。",
    );
  }
  if (!allowed.includes(viewer.staffAccount.role)) {
    throw new ApiError(403, "staff_required", "没有对应的治理后台权限。");
  }
  return {
    ...viewer,
    staffRole: viewer.staffAccount.role,
  };
}

export async function getStaffViewer() {
  try {
    return await requireStaffSessionViewer();
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) return null;
    throw error;
  }
}
