import { redirect } from "next/navigation";

import { StaffMfaSecurityClient } from "@/components/staff-mfa-security-client";
import { getStaffViewer } from "@/lib/server/auth/staff";

export default async function StaffSecurityPage() {
  if (!(await getStaffViewer())) redirect("/admin/login");
  return <StaffMfaSecurityClient />;
}
