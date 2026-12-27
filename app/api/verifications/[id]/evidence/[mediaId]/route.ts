import { and, eq } from "drizzle-orm";

import { ApiError, withApi } from "@/lib/server/api-response";
import {
  getSessionViewer,
  getStaffSessionViewer,
} from "@/lib/server/auth/session";
import { getDatabase } from "@/lib/server/db/client";
import {
  mediaAssets,
  verificationEvidence,
  verificationRequests,
} from "@/lib/server/db/schema";
import { staffCapabilities } from "@/lib/server/management-authorization";
import { createPrivateReadUrl } from "@/lib/server/r2";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; mediaId: string }> },
) {
  return withApi(async () => {
    const [viewer, staffViewer] = await Promise.all([
      getSessionViewer(),
      getStaffSessionViewer(),
    ]);
    if (!viewer && !staffViewer) {
      throw new ApiError(401, "unauthorized", "请先登录。");
    }
    if (
      staffViewer &&
      !staffCapabilities(staffViewer.staffAccount.role).includes(
        "verification.review",
      )
    ) {
      throw new ApiError(403, "forbidden", "无权查看认证材料。");
    }

    const { id, mediaId } = await params;
    const db = getDatabase();
    const [row] = await db
      .select({ request: verificationRequests, asset: mediaAssets })
      .from(verificationEvidence)
      .innerJoin(
        verificationRequests,
        eq(verificationRequests.id, verificationEvidence.requestId),
      )
      .innerJoin(mediaAssets, eq(mediaAssets.id, verificationEvidence.mediaId))
      .where(
        and(
          eq(verificationEvidence.requestId, id),
          eq(verificationEvidence.mediaId, mediaId),
        ),
      )
      .limit(1);
    if (!row) {
      throw new ApiError(404, "not_found", "认证材料不存在。");
    }
    if (row.request.userId !== viewer?.user.id && !staffViewer) {
      throw new ApiError(403, "forbidden", "无权查看该认证材料。");
    }
    return {
      url: await createPrivateReadUrl(row.asset.objectKey),
      expiresIn: 300,
    };
  });
}
