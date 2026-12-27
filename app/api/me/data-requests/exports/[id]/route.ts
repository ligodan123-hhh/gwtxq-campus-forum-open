import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import { downloadDataExport } from "@/lib/server/account-data-requests";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const { id } = await params;
    return downloadDataExport(viewer.user.id, id);
  });
}
