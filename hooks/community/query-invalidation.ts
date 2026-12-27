import type { QueryClient } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";

import type { PostInteractionPatch } from "@/lib/community/types";

const contentQueryRoots = new Set([
  "community-feed",
  "feed",
  "profile",
  "me",
  "post",
]);

export function invalidateCommunityContentQueries(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey }) => contentQueryRoots.has(String(queryKey[0] ?? "")),
  });
}

export function cancelCommunityContentQueries(queryClient: QueryClient) {
  return queryClient.cancelQueries({
    predicate: ({ queryKey, state }) => {
      // Progressive comments may still be loading when the reader likes/saves
      // the body. There is no cached projection to optimistically overwrite yet;
      // cancelling that first read would leave the comments permanently pending.
      if (queryKey[0] === "post" && queryKey[2] === "comments" && state.data === undefined)
        return false;
      return contentQueryRoots.has(String(queryKey[0] ?? ""));
    },
  });
}

type CommunityCacheSnapshot = Array<[QueryKey, unknown]>;

function patchContentValue(
  value: unknown,
  patch: PostInteractionPatch,
): unknown {
  if (Array.isArray(value))
    return value.map((item) => patchContentValue(item, patch));
  if (!value || typeof value !== "object") return value;

  const record = value as Record<string, unknown>;
  const next = Object.fromEntries(
    Object.entries(record).map(([key, item]) => [
      key,
      patchContentValue(item, patch),
    ]),
  );

  if (record.contentId === patch.contentId && record.interactions) {
    const interactions = record.interactions as Record<string, unknown>;
    next.interactions = {
      ...interactions,
      ...(patch.liked !== undefined ? { liked: patch.liked } : {}),
      ...(patch.saved !== undefined ? { saved: patch.saved } : {}),
      ...(patch.likeCount !== undefined
        ? { likeCount: patch.likeCount }
        : {}),
      ...(patch.saveCount !== undefined
        ? { saveCount: patch.saveCount }
        : {}),
      ...(patch.commentCount !== undefined
        ? { commentCount: patch.commentCount }
        : {}),
    };
  }

  if (record.id === patch.contentId && record.stats && record.viewer) {
    const stats = record.stats as Record<string, unknown>;
    const viewer = record.viewer as Record<string, unknown>;
    next.stats = {
      ...stats,
      ...(patch.likeCount !== undefined ? { likes: patch.likeCount } : {}),
      ...(patch.saveCount !== undefined ? { saves: patch.saveCount } : {}),
      ...(patch.commentCount !== undefined
        ? { comments: patch.commentCount }
        : {}),
    };
    next.viewer = {
      ...viewer,
      ...(patch.liked !== undefined ? { liked: patch.liked } : {}),
      ...(patch.saved !== undefined ? { saved: patch.saved } : {}),
    };
  }

  return next;
}

export function applyCommunityContentPatch(
  queryClient: QueryClient,
  patch: PostInteractionPatch,
): CommunityCacheSnapshot {
  const snapshots = queryClient.getQueriesData({
    predicate: ({ queryKey }) =>
      contentQueryRoots.has(String(queryKey[0] ?? "")),
  });
  for (const [queryKey] of snapshots) {
    queryClient.setQueryData(queryKey, (current: unknown) =>
      patchContentValue(current, patch),
    );
  }
  return snapshots;
}

export function restoreCommunityContentSnapshots(
  queryClient: QueryClient,
  snapshots: CommunityCacheSnapshot,
) {
  for (const [queryKey, value] of snapshots)
    queryClient.setQueryData(queryKey, value);
}
