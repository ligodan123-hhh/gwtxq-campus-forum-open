import { withApi } from "@/lib/server/api-response";
import { clearSession } from "@/lib/server/auth/session";

export async function POST() {
  return withApi(async () => {
    await clearSession();
    return { loggedOut: true };
  });
}
