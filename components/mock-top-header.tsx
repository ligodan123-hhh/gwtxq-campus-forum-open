"use client";

import { useEffect } from "react";

import type { HeaderProfile } from "@/components/top-header";
import { useMockStore } from "@/hooks/use-mock-store";

// Loaded only in local mock mode. Production remains driven by bootstrap.
export function MockHeaderProfile({
  onProfileChange,
}: {
  onProfileChange: (profile: HeaderProfile) => void;
}) {
  const { state } = useMockStore();
  const { nickname, initials, handle, avatarMediaId } = state.profile;

  useEffect(() => {
    onProfileChange({ nickname, initials, handle, avatarMediaId });
  }, [nickname, initials, handle, avatarMediaId, onProfileChange]);

  return null;
}
