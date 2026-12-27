import { and, count, eq, isNull } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireStaff } from "@/lib/server/auth/staff";
import { getStaffMfaState } from "@/lib/server/auth/staff-mfa";
import { getDatabase } from "@/lib/server/db/client";
import { staffMfaRecoveryCodes } from "@/lib/server/db/schema";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireStaff();
    const [state, [recovery]] = await Promise.all([
      getStaffMfaState(viewer.staffAccount.id),
      getDatabase().select({ total: count() }).from(staffMfaRecoveryCodes).where(and(eq(staffMfaRecoveryCodes.staffAccountId, viewer.staffAccount.id), isNull(staffMfaRecoveryCodes.consumedAt))),
    ]);
    return {
      ...state,
      recoveryCodesRemaining: Number(recovery.total),
      sessionMfaVerifiedAt: viewer.mfaVerifiedAt?.toISOString() ?? null,
    };
  });
}
