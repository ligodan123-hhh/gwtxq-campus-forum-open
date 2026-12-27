import { ApiError, withApi } from "@/lib/server/api-response";
import { getSessionViewer } from "@/lib/server/auth/session";
import { readCommunityAccount } from "@/lib/server/community-accounts";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withApi(async () => {
    const viewer = await getSessionViewer();
    const { id } = await params;
    const account = await readCommunityAccount(id, viewer?.user.id);
    if (!account)
      throw new ApiError(404, "account_not_found", "账号不存在或当前不可访问。");
    return account;
  });
}
