import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { ContentViewModel } from "@/api/types";
import { togglePostLike, togglePostSave } from "@/lib/interactions";

/** Patch every cached list page (home feed and circle streams) so counts stay in sync across screens. */
function useListPatcher() {
  const queryClient = useQueryClient();
  return useCallback(
    (id: string, patch: Partial<ContentViewModel["interaction"]>) => {
      const apply = (current: unknown) => {
        if (!current || typeof current !== "object") return current;
        const pages = (current as { pages?: Array<{ items: ContentViewModel[] }> }).pages;
        if (!pages) return current;
        return {
          ...(current as object),
          pages: pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.contentId === id
                ? { ...item, interaction: { ...item.interaction, ...patch } }
                : item,
            ),
          })),
        };
      };
      queryClient.setQueriesData({ queryKey: ["feed"] }, apply);
      queryClient.setQueriesData({ queryKey: ["circle-posts"] }, apply);
    },
    [queryClient],
  );
}

export function useToggleLikeFromList() {
  const queryClient = useQueryClient();
  const patchFeed = useListPatcher();
  const pending = useRef(new Set<string>());
  return useCallback(
    async (post: ContentViewModel) => {
      const id = post.contentId;
      if (pending.current.has(id)) return;
      pending.current.add(id);
      // Optimistic: flip immediately, then roll the whole feed back on failure.
      const nextLiked = !post.interaction.liked;
      const optimistic = Math.max(0, post.interaction.likeCount + (nextLiked ? 1 : -1));
      patchFeed(id, { liked: nextLiked, likeCount: optimistic });
      try {
        const result = await togglePostLike(id, nextLiked);
        patchFeed(id, { liked: result.liked, likeCount: result.total });
      } catch {
        patchFeed(id, { liked: post.interaction.liked, likeCount: post.interaction.likeCount });
        void queryClient.invalidateQueries({ queryKey: ["feed"] });
        void queryClient.invalidateQueries({ queryKey: ["circle-posts"] });
      } finally {
        pending.current.delete(id);
      }
    },
    [patchFeed, queryClient],
  );
}

export function useToggleSaveFromList() {
  const queryClient = useQueryClient();
  const patchFeed = useListPatcher();
  const pending = useRef(new Set<string>());
  return useCallback(
    async (post: ContentViewModel) => {
      const id = post.contentId;
      if (pending.current.has(id)) return;
      pending.current.add(id);
      const nextSaved = !post.interaction.saved;
      const optimistic = Math.max(0, post.interaction.saveCount + (nextSaved ? 1 : -1));
      patchFeed(id, { saved: nextSaved, saveCount: optimistic });
      try {
        const result = await togglePostSave(id, nextSaved);
        patchFeed(id, { saved: result.saved, saveCount: result.total });
      } catch {
        patchFeed(id, { saved: post.interaction.saved, saveCount: post.interaction.saveCount });
        void queryClient.invalidateQueries({ queryKey: ["feed"] });
        void queryClient.invalidateQueries({ queryKey: ["circle-posts"] });
      } finally {
        pending.current.delete(id);
      }
    },
    [patchFeed, queryClient],
  );
}
