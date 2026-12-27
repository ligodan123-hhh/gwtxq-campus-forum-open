import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { mediaAssets } from "@/lib/server/db/schema";
import { assertMediaUnreferenced, cleanupUnreferencedMedia } from "@/lib/server/media-lifecycle";

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const { mediaId } = z.object({ mediaId: z.string().uuid() }).parse(await request.json());
    const db = getDatabase();
    const [asset] = await db.select().from(mediaAssets).where(and(eq(mediaAssets.id, mediaId), eq(mediaAssets.ownerId, viewer.user.id))).limit(1);
    if (!asset) throw new ApiError(404, "not_found", "图片记录不存在。" );
    await assertMediaUnreferenced(mediaId);
    const cleanup = await cleanupUnreferencedMedia([mediaId]);
    if (cleanup.deleted.includes(mediaId)) return { deleted: true, pending: false };
    // Nothing referenced the asset and the row is gone from the report above, so
    // a remaining outcome is a retryable storage or upload state.
    return { deleted: false, pending: cleanup.pending.includes(mediaId) };
  });
}
