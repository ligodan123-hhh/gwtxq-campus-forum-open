import { withApi, ApiError } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { findPost } from "@/lib/server/data/posts";
import { listPostComments } from "@/lib/server/data/post-comments";
import { createComment } from "@/lib/server/comment-create";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCampusMember();
    if (!(await findPost(id, viewer?.user.id))) throw new ApiError(404, "not_found", "帖子不存在或不可见。");
    return listPostComments(id, viewer.user.id);
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return createComment(request, context, "legacy");
}
