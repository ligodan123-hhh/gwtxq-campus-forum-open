import { withApi } from "@/lib/server/api-response";
import { z } from "zod";
import {
  clearMobileSession,
  parseBearerToken,
} from "@/lib/server/auth/session";

const schema = z.object({ pushToken: z.string().trim().min(1).max(400).optional() });

/** Retire this session and its device binding atomically. Empty body supports older apps. */
export async function POST(request: Request) {
  return withApi(async () => {
    const token = parseBearerToken(request.headers.get("authorization"));
    const body = await request.text();
    const input = schema.parse(body ? JSON.parse(body) : {});
    if (token) await clearMobileSession(token, input.pushToken);
    return { loggedOut: true };
  });
}
