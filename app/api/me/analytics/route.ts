import { z } from "zod";

import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import {
  creatorAnalyticsCsv,
  getCreatorAnalytics,
} from "@/lib/server/creator-analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const format = z.enum(["json", "csv"]).catch("json").parse(
      new URL(request.url).searchParams.get("format") ?? "json",
    );
    const data = await getCreatorAnalytics(viewer.user.id);
    if (format === "csv") {
      if (!data.canExport) {
        throw new ApiError(403, "analytics_export_requires_pro", "创作报表导出仅向 Pro 会员开放。");
      }
      return {
        filename: `校园同学圈-创作数据-${new Date().toISOString().slice(0, 10)}.csv`,
        csv: creatorAnalyticsCsv(data),
      };
    }
    return data;
  });
}
