import { and, count, eq, inArray, isNull } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import { posts } from "@/lib/server/db/schema";

const featureTypes = [
  "market",
  "errand",
  "skills",
  "buddy",
  "lost",
  "treehole",
] as const;

export async function GET() {
  return withApi(async () => {
    await requireCampusMember();
    const rows = await getDatabase()
      .select({ type: posts.type, total: count() })
      .from(posts)
      .where(
        and(
          inArray(posts.type, [...featureTypes]),
          eq(posts.visibility, "public"),
          eq(posts.auditStatus, "approved"),
          eq(posts.status, "active"),
          isNull(posts.deletedAt),
        ),
      )
      .groupBy(posts.type);
    return Object.fromEntries(
      featureTypes.map((type) => [
        type,
        Number(rows.find((row) => row.type === type)?.total ?? 0),
      ]),
    );
  });
}
