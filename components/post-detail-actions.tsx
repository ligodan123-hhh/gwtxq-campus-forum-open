"use client";

import { focusPostCommentComposer } from "@/components/post-comment-thread";
import { PostDetailActionBar, PostDetailFooter } from "@/components/post-detail-action-bar";
import { usePost } from "@/hooks/community/use-post";
import { getPostInteractions } from "@/lib/mock-store";

type InteractionSource = Parameters<typeof getPostInteractions>[1];

export function PostDetailActions({ postId, source, onShare }: { postId: string; source: InteractionSource; onShare?: () => void }) {
  const { interactions, error, toggleLike, toggleSave } = usePost({ contentId: postId, source });
  return (
    <PostDetailFooter>
        <PostDetailActionBar
          postId={postId}
          interactions={interactions}
          error={error}
          onLike={toggleLike}
          onSave={toggleSave}
          onComment={() => focusPostCommentComposer(postId)}
          onShare={onShare}
        />
    </PostDetailFooter>
  );
}
