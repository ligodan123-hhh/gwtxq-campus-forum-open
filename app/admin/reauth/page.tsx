import { redirect } from "next/navigation";

import { getStaffSessionViewer } from "@/lib/server/auth/session";
import { staffAdminReturnTo } from "@/lib/server/auth/staff";

export default async function StaffReauthPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const viewer = await getStaffSessionViewer();
  if (!viewer) redirect("/admin/login");
  if (viewer.staffAccount.requiresPasswordReset) redirect("/admin/password");
  if (!viewer.mfaVerifiedAt) redirect("/admin/login");
  redirect(staffAdminReturnTo((await searchParams).returnTo));
}
