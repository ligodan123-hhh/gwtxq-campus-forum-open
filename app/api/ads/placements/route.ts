import { z } from "zod";

import { AD_PLACEMENTS } from "@/lib/advertising";
import { withApi } from "@/lib/server/api-response";
import { listSponsoredPlacements } from "@/lib/server/advertising";
import { requireViewer } from "@/lib/server/auth/session";

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const placement = z
      .enum(AD_PLACEMENTS)
      .parse(new URL(request.url).searchParams.get("placement"));
    return { items: await listSponsoredPlacements(placement, viewer.user.id) };
  });
}
