import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { syncUserMissions } from "@/lib/server/missions";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return {
      items: await syncUserMissions(viewer.user.id),
      notice:
        "任务进度来自审核通过且未撤销的真实事件；打开页面或点击按钮不会直接增加进度。",
    };
  });
}
