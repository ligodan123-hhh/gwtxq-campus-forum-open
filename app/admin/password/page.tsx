import { redirect } from "next/navigation";

import { StaffPasswordResetClient } from "@/components/staff-password-reset-client";
import { getStaffSessionViewer } from "@/lib/server/auth/session";

export default async function StaffPasswordPage() {
  const viewer = await getStaffSessionViewer();
  if (!viewer) redirect("/admin/login");
  if (!viewer.staffAccount.requiresPasswordReset) redirect("/admin");
  return <StaffPasswordResetClient />;
}
