import { ApiError, withApi } from "@/lib/server/api-response";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return withApi(async () => {
    await params;
    throw new ApiError(
      410,
      "legacy_organizations_retired",
      "旧组织内容已迁移到对应普通账号主页。",
    );
  });
}
