import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { pushTokens, sessions } from "@/lib/server/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const registerSchema = z.object({
  token: z.string().trim().min(1).max(400),
  platform: z.string().trim().min(1).max(40),
  deviceId: z.string().trim().max(200).optional().nullable(),
});

/**
 * Register / refresh the current user's push token (Expo push token).
 *
 * RC 2.2 — closes the W4 gap where mobile/src/lib/push.ts POSTed to
 * /api/push-tokens and silently swallowed the 404. A user may register many
 * devices; the token itself is globally unique, so re-registering the same
 * token upserts the row (re-binding it to the current user and bumping
 * lastSeenAt) instead of creating duplicates.
 */
export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = registerSchema.parse(await request.json());
    // The server owns the mobile binding; a client-supplied label cannot prove a live session.
    const deviceId = viewer.audience === "mobile" ? viewer.sessionId : input.deviceId?.trim() || null;
    const db = getDatabase();
    return db.transaction(async transaction => {
      if (viewer.audience === "mobile") {
        const [session] = await transaction.select({ expiresAt: sessions.expiresAt }).from(sessions)
          .where(and(eq(sessions.id, viewer.sessionId), eq(sessions.userId, viewer.user.id), eq(sessions.audience, "mobile"))).for("update");
        // requireViewer may have succeeded before a concurrent logout acquired the lock.
        if (!session || session.expiresAt.getTime() <= Date.now()) throw new ApiError(401, "unauthorized", "登录状态已失效，请重新登录。");
      }
      const [row] = await transaction
        .insert(pushTokens)
        .values({
          userId: viewer.user.id,
          token: input.token,
          platform: input.platform,
          deviceId,
        })
        .onConflictDoUpdate({
          target: pushTokens.token,
          set: {
            userId: viewer.user.id,
            platform: input.platform,
            deviceId,
            lastSeenAt: new Date(),
            updatedAt: new Date(),
          },
        })
        .returning({ id: pushTokens.id, token: pushTokens.token });
      return { id: row.id, token: row.token };
    });
  });
}

/**
 * Unregister a device token (logout / uninstall). Resolves the token from the
 * JSON body ({ token }) or the ?token= query string so both call styles work.
 * Only the owning user can remove their own token.
 */
export async function DELETE(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const url = new URL(request.url);
    let token = url.searchParams.get("token")?.trim() || "";
    if (!token) {
      try {
        const body = (await request.json()) as { token?: string };
        token = (body.token ?? "").trim();
      } catch {
        token = "";
      }
    }
    if (!token) return { removed: 0 };
    const removed = await getDatabase()
      .delete(pushTokens)
      .where(and(eq(pushTokens.token, token), eq(pushTokens.userId, viewer.user.id)))
      .returning({ id: pushTokens.id });
    return { removed: removed.length };
  });
}
