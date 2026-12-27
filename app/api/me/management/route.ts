import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import {
  getManagementContext,
  getManagementWorkspace,
} from "@/lib/server/management-authorization";

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    const [context, workspace] = await Promise.all([
      getManagementContext(viewer.user.id, { includePlatform: false }),
      getManagementWorkspace(viewer.user.id, { includePlatform: false }),
    ]);
    return { ...context, workspace };
  });
}
