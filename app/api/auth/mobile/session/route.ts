import { withApi } from "@/lib/server/api-response";
import {
  clearMobileSession,
  getMobileSessionViewer,
  parseBearerToken,
} from "@/lib/server/auth/session";
import { getCampusCapabilities } from "@/lib/campus-capabilities";

/**
 * Native-app session probe. Returns the same shape as /api/auth/session so the
 * app can share one bootstrap contract, but resolves the viewer from the bearer
 * token rather than a cookie.
 */
export async function GET(request: Request) {
  return withApi(async () => {
    const token = parseBearerToken(request.headers.get("authorization"));
    const viewer = token ? await getMobileSessionViewer(token) : null;
    return viewer
      ? {
          authenticated: true,
          user: {
            id: viewer.user.id,
            email: viewer.user.email,
            handle: viewer.user.handle,
            emailVerified: viewer.user.emailVerified,
            campusAccessStatus: viewer.user.campusAccessStatus,
          },
          capabilities: getCampusCapabilities(viewer.user),
          profile: viewer.profile,
        }
      : { authenticated: false };
  });
}

/** Revokes the presented bearer token. */
export async function DELETE(request: Request) {
  return withApi(async () => {
    const token = parseBearerToken(request.headers.get("authorization"));
    if (token) await clearMobileSession(token);
    return { loggedOut: true };
  });
}
