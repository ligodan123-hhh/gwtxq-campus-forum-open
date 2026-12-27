import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { getWorkflowForUser } from "@/lib/server/workflow-service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id } = await params;
    return getWorkflowForUser({ viewerId: viewer.user.id, workflowId: id });
  });
}
