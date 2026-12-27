import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { listAuthorPosts } from "@/lib/server/data/posts";
import { requireProfileAccess } from "@/lib/server/profile-visibility";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApi(async () => {
    const { id } = await params;
    const viewer = await requireCampusMember();
    const access = await requireProfileAccess(id, viewer?.user.id);
    if (access.privacy.showPosts === false && !access.owner) return [];
    return listAuthorPosts(id, viewer?.user.id);
  });
}
