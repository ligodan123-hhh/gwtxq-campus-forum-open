import { withApi } from "@/lib/server/api-response";
import { requireStaff } from "@/lib/server/auth/staff";
import { regenerateRecoveryCodes } from "@/lib/server/auth/staff-mfa";

export async function POST() {
  return withApi(async () => {
    const viewer = await requireStaff();
    return { recoveryCodes: await regenerateRecoveryCodes(viewer.staffAccount.id) };
  });
}
