import { ApiError, withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    await requireViewer();
    await params;
    return [];
  });
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    await requireViewer();
    await params;
    throw new ApiError(410, "organization_members_retired", "多人组织成员角色已停用。");
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    await requireViewer();
    await params;
    throw new ApiError(410, "organization_members_retired", "多人组织成员角色已停用。");
  });
}
