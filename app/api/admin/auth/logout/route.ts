import { withApi } from "@/lib/server/api-response";
import { clearStaffSession } from "@/lib/server/auth/session";

export async function POST() {
  return withApi(async () => {
    await clearStaffSession();
    return { ok: true };
  });
}
