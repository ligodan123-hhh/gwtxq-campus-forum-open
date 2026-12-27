import { requireViewer } from "@/lib/server/auth/session";
import { withApi } from "@/lib/server/api-response";
import { listFeed } from "@/lib/server/data/posts";
import type { posts } from "@/lib/server/db/schema";
import { isRecommendationV2Enabled } from "@/lib/server/feature-flags";

const validTypes = new Set([
  "daily",
  "circle",
  "market",
  "errand",
  "skills",
  "buddy",
  "lost",
  "treehole",
]);

export async function GET(request: Request) {
  return withApi(async (timing) => {
    const url = new URL(request.url);
    const viewer = await timing.measure("auth", requireViewer);
    const type = url.searchParams.get("type");
    const requestedMode = url.searchParams.get("mode");
    let mode: "following" | "latest" | "recommended" =
      requestedMode === "following" ||
      requestedMode === "latest" ||
      requestedMode === "recommended"
        ? requestedMode
        : url.searchParams.get("scope") === "following"
          ? "following"
          : "recommended";
    if (mode === "recommended" && !isRecommendationV2Enabled()) mode = "latest";
    return timing.measure("feed", () =>
      listFeed({
        cursor: url.searchParams.get("cursor"),
        type:
          type && validTypes.has(type)
            ? (type as typeof posts.$inferSelect.type)
            : undefined,
        limit: Number(url.searchParams.get("limit") ?? 20),
        viewerId: viewer.user.id,
        mode,
      }),
    );
  });
}
