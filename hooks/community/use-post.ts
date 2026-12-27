"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useCommunityRepository } from "@/components/server-state-provider";
import {
  applyCommunityContentPatch,
  cancelCommunityContentQueries,
  restoreCommunityContentSnapshots,
} from "@/hooks/community/query-invalidation";
import { useMockPostInteractions } from "@/hooks/mock-bridge";
import type { MockInteractionSource } from "@/hooks/mock-bridge-types";
import type { PostInteractionState } from "@/lib/community/types";
import { broadcastCommunitySync } from "@/lib/community/sync-events";

type InteractionSource = MockInteractionSource;

export function usePost({
  contentId,
  source,
  remote,
}: {
  contentId: string;
  source?: InteractionSource;
  remote?: PostInteractionState;
}) {
  const repository = useCommunityRepository();
  const queryClient = useQueryClient();
  const local = useMockPostInteractions(source);
  const [optimistic, setOptimistic] = useState<PostInteractionState | null>(null);
  const [error, setError] = useState("");
  const pendingRef = useRef(0);
  const versionsRef = useRef({ like: 0, save: 0 });
  const desiredRef = useRef<Partial<Record<"like" | "save", boolean>>>({});

  useEffect(
    () => {
      if (pendingRef.current === 0) setOptimistic(null);
    },
    [remote?.liked, remote?.saved, remote?.likeCount, remote?.saveCount, remote?.commentCount],
  );

  const interactions: PostInteractionState = repository.mode === "mock"
    ? local
      ? {
          liked: local.liked,
          saved: local.saved,
          likeCount: local.likes,
          saveCount: local.saves,
          commentCount: local.comments,
        }
      : remote ?? {
          liked: false,
          saved: false,
          likeCount: 0,
          saveCount: 0,
          commentCount: 0,
        }
    : optimistic ?? remote ?? {
        liked: false,
        saved: false,
        likeCount: 0,
        saveCount: 0,
        commentCount: 0,
      };
  const interactionsRef = useRef(interactions);
  interactionsRef.current = interactions;

  const interactionMutation = useMutation({
    scope: { id: `content-interaction:${contentId}` },
    mutationFn: (variables: {
      action: "like" | "save";
      active: boolean;
      version: number;
      previous: PostInteractionState;
      next: PostInteractionState;
    }) => repository.toggleInteraction(contentId, variables.action, variables.active),
    onMutate: async (variables) => {
      setError("");
      pendingRef.current += 1;
      if (repository.mode !== "api") return { snapshots: [] };
      await cancelCommunityContentQueries(queryClient);
      const snapshots = applyCommunityContentPatch(queryClient, {
        contentId,
        ...(variables.action === "like"
          ? { liked: variables.next.liked, likeCount: variables.next.likeCount }
          : { saved: variables.next.saved, saveCount: variables.next.saveCount }),
      });
      return { snapshots };
    },
    onSuccess: (result, variables, context) => {
      const latest = versionsRef.current[variables.action] === variables.version;
      if (!result.ok) {
        if (latest) {
          setOptimistic(variables.previous);
          interactionsRef.current = variables.previous;
          restoreCommunityContentSnapshots(queryClient, context?.snapshots ?? []);
          setError(result.error);
        }
        return;
      }
      if (repository.mode !== "api" || !latest) return;
      const canonical = {
        ...interactionsRef.current,
        ...(result.data.liked !== undefined ? { liked: result.data.liked } : {}),
        ...(result.data.saved !== undefined ? { saved: result.data.saved } : {}),
        ...(result.data.likeCount !== undefined ? { likeCount: result.data.likeCount } : {}),
        ...(result.data.saveCount !== undefined ? { saveCount: result.data.saveCount } : {}),
      };
      interactionsRef.current = canonical;
      setOptimistic(canonical);
      applyCommunityContentPatch(queryClient, result.data);
      broadcastCommunitySync({ type: "content.changed", contentId });
    },
    onError: (mutationError, variables, context) => {
      if (versionsRef.current[variables.action] !== variables.version) return;
      setOptimistic(variables.previous);
      interactionsRef.current = variables.previous;
      restoreCommunityContentSnapshots(queryClient, context?.snapshots ?? []);
      setError(mutationError instanceof Error ? mutationError.message : "互动失败，请稍后重试。");
    },
    onSettled: (_result, _error, variables) => {
      pendingRef.current = Math.max(0, pendingRef.current - 1);
      if (versionsRef.current[variables.action] === variables.version)
        delete desiredRef.current[variables.action];
    },
  });

  function toggle(action: "like" | "save") {
    const previous = interactionsRef.current;
    const activeKey = action === "like" ? "liked" : "saved";
    const countKey = action === "like" ? "likeCount" : "saveCount";
    const active = desiredRef.current[action] ?? previous[activeKey];
    const nextActive = !active;
    const next = {
      ...previous,
      [activeKey]: nextActive,
      [countKey]: Math.max(0, previous[countKey] + (nextActive ? 1 : -1)),
    };
    const version = versionsRef.current[action] + 1;
    versionsRef.current[action] = version;
    desiredRef.current[action] = nextActive;
    interactionsRef.current = next;
    if (repository.mode === "api") setOptimistic(next);
    interactionMutation.mutate({ action, active: nextActive, version, previous, next });
  }

  return {
    interactions,
    error,
    toggleLike: () => void toggle("like"),
    toggleSave: () => void toggle("save"),
  };
}
