import { z } from "zod";

import { CAMPUS_PLACE_CATEGORIES } from "@/lib/campus-places";
import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { listCampusPlaces } from "@/lib/server/campus-places";

const usageSchema = z.enum(["help", "meeting", "any"]);

export async function GET(request: Request) {
  return withApi(async () => {
    await requireViewer();
    const params = new URL(request.url).searchParams;
    const query = z.string().trim().max(80).parse(params.get("q") ?? "");
    const usage = usageSchema.parse(params.get("usage") ?? "any");
    const places = await listCampusPlaces({ query, usage });
    return {
      items: places,
      categories: CAMPUS_PLACE_CATEGORIES,
    };
  });
}
