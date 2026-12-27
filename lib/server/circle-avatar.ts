import { and, eq, inArray } from "drizzle-orm";

import { getDatabase, withDatabaseReadRetry } from "@/lib/server/db/client";
import { mediaAssets } from "@/lib/server/db/schema";

export type CircleAvatarAsset = {
  id: string;
  publicUrl: string | null;
  width: number | null;
  height: number | null;
};

export async function loadCircleAvatarMap(mediaIds: Array<string | null | undefined>) {
  const ids = Array.from(
    new Set(mediaIds.filter((id): id is string => Boolean(id))),
  );
  if (!ids.length) return new Map<string, CircleAvatarAsset>();

  const rows = await withDatabaseReadRetry(() =>
    getDatabase()
      .select({
        id: mediaAssets.id,
        publicUrl: mediaAssets.publicUrl,
        width: mediaAssets.width,
        height: mediaAssets.height,
      })
      .from(mediaAssets)
      .where(
        and(
          inArray(mediaAssets.id, ids),
          eq(mediaAssets.status, "ready"),
          eq(mediaAssets.purpose, "circle-avatar"),
        ),
      ),
  );

  return new Map(rows.map((row) => [row.id, row]));
}

export function circleAvatarFromMap(
  mediaId: string | null | undefined,
  mediaMap: ReadonlyMap<string, CircleAvatarAsset>,
) {
  return mediaId ? mediaMap.get(mediaId) ?? null : null;
}
