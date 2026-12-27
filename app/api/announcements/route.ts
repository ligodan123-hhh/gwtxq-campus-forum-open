import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { getSessionViewer, requireViewer } from "@/lib/server/auth/session";
import {
  listActiveAnnouncements,
  listAnnouncementArchive,
  recordAnnouncementReceipt,
} from "@/lib/server/announcements";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withApi(async () => {
    const viewer = await getSessionViewer();
    const url = new URL(request.url);
    if (url.searchParams.get("view") === "archive") {
      if (!viewer) return { items: [] };
      return {
        items: await listAnnouncementArchive({
          userId: viewer.user.id,
          verified: viewer.user.campusAccessStatus === "approved",
          limit: Number(url.searchParams.get("limit")) || 50,
        }),
      };
    }
    const placementParam = url.searchParams.get("placement");
    const validPlacements = [
      "global_banner",
      "top_banner",
      "home_inline",
      "page_guidance",
      "modal",
      "notification_center",
    ];
    const placement = validPlacements.includes(placementParam ?? "")
      ? (placementParam as
          | "global_banner"
          | "top_banner"
          | "home_inline"
          | "page_guidance"
          | "modal"
          | "notification_center")
      : undefined;
    return {
      items: await listActiveAnnouncements({
        userId: viewer?.user.id,
        verified: viewer?.user.campusAccessStatus === "approved",
        placement,
      }),
    };
  });
}

const receiptSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(["read", "dismiss", "confirm"]),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = receiptSchema.parse(await request.json());
    return recordAnnouncementReceipt({
      announcementId: input.id,
      userId: viewer.user.id,
      action: input.action,
    });
  });
}
