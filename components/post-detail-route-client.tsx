import { ServerPostDetailClient } from "@/components/server-post-detail-client";
import type { ServerFeedItem } from "@/lib/community/types";
import type { PostCommentViewModel } from "@/lib/server/data/post-comments";

export function PostDetailRouteClient({
  postId,
  initialPost,
  initialComments,
}: {
  postId: string;
  initialPost: ServerFeedItem | null;
  initialComments?: PostCommentViewModel[];
}) {
  if (!initialPost) return null;
  return (
    <ServerPostDetailClient
      postId={postId}
      initialPost={initialPost}
      initialComments={initialComments}
    />
  );
}
