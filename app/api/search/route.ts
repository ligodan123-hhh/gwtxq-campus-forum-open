import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { searchCommunity } from "@/lib/server/data/search";

const searchTypeSchema = z.enum([
  "all",
  "post",
  "circle",
  "market",
  "errand",
  "skills",
  "buddy",
  "lost",
  "treehole",
  "user",
  "place",
  "action",
]);

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const params = new URL(request.url).searchParams;
    const input = {
      query: z.string().trim().max(80).parse(params.get("q") ?? ""),
      type: searchTypeSchema.parse(params.get("type") ?? "all"),
      limit: z.coerce.number().int().min(1).max(50).parse(params.get("limit") ?? 30),
      cursor: params.get("cursor"),
    };
    return searchCommunity(
      {
        id: viewer.user.id,
        campusAccessStatus: viewer.user.campusAccessStatus,
      },
      input,
    );
  });
}
