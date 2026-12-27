import { LocalPostDetailClient } from "@/components/local-post-detail-client";
import { PostDetailClient } from "@/components/post-detail-client";
import { getPostDetailById } from "@/lib/mock-data";
import type { ServerFeedItem } from "@/lib/community/types";
import type { PostCommentViewModel } from "@/lib/server/data/post-comments";

export function PostDetailRouteClient({
  postId,
}: {
  postId: string;
  initialPost: ServerFeedItem | null;
  initialComments?: PostCommentViewModel[];
}) {
  const post = getPostDetailById(postId);
  return post ? (
    <PostDetailClient post={post} />
  ) : (
    <LocalPostDetailClient postId={postId} />
  );
}
