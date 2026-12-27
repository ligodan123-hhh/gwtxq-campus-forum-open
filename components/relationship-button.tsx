"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import {
  publishRelationshipChange,
  subscribeRelationshipChange,
} from "@/lib/relationship-sync";

export function RelationshipButton({
  userId,
  initialFollowing,
  followsYou = false,
  blocked = false,
  compact = false,
  onCanonicalChange,
}: {
  userId: string;
  initialFollowing: boolean;
  followsYou?: boolean;
  blocked?: boolean;
  compact?: boolean;
  onCanonicalChange?: (following: boolean) => void;
}) {
  const [following, setFollowing] = useState(initialFollowing);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const persistedRef = useRef(initialFollowing);
  const desiredRef = useRef(initialFollowing);
  const runningRef = useRef(false);
  const latestSyncAtRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (runningRef.current) return;
    persistedRef.current = initialFollowing;
    desiredRef.current = initialFollowing;
    setFollowing(initialFollowing);
  }, [initialFollowing]);

  useEffect(() => subscribeRelationshipChange((detail) => {
    if (detail.userId !== userId || detail.updatedAt <= latestSyncAtRef.current) return;
    latestSyncAtRef.current = detail.updatedAt;
    persistedRef.current = detail.following;
    if (!runningRef.current) desiredRef.current = detail.following;
    setFollowing(runningRef.current ? desiredRef.current : detail.following);
  }), [userId]);

  async function drain() {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      while (persistedRef.current !== desiredRef.current) {
        const requested = desiredRef.current;
        try {
          const result = await apiRequest<{ following: boolean }>(
            `/api/profiles/${userId}/follow`,
            {
              method: "POST",
              body: JSON.stringify({ action: requested ? "follow" : "unfollow" }),
            },
          );
          persistedRef.current = result.following;
          const updatedAt = Math.max(Date.now(), latestSyncAtRef.current + 1);
          latestSyncAtRef.current = Math.max(latestSyncAtRef.current, updatedAt);
          publishRelationshipChange({ userId, following: result.following, updatedAt });
          onCanonicalChange?.(result.following);
        } catch {
          desiredRef.current = persistedRef.current;
          if (mountedRef.current) {
            setFollowing(persistedRef.current);
            setFailed(true);
          }
          break;
        }
      }
    } finally {
      runningRef.current = false;
      if (mountedRef.current) {
        setFollowing(persistedRef.current);
        setBusy(false);
      }
    }
  }

  const toggle = () => {
    if (blocked) return;
    const next = !desiredRef.current;
    desiredRef.current = next;
    setFollowing(next);
    setFailed(false);
    void drain();
  };
  const label = following
    ? followsYou
      ? "互相关注"
      : "已关注"
    : followsYou
      ? "回关"
      : "关注";

  return (
    <Button
      type="button"
      size={compact ? "sm" : "default"}
      variant={following ? "secondary" : compact ? "default" : "outline"}
      className={compact ? "min-h-11 min-w-[72px] rounded-full" : "min-w-0 rounded-full bg-background/90 px-4"}
      disabled={blocked}
      aria-busy={busy}
      aria-pressed={following}
      title={failed ? "刚才的操作没有成功，已恢复原状态" : undefined}
      onClick={toggle}
    >
      {failed ? "重试" : label}
    </Button>
  );
}
