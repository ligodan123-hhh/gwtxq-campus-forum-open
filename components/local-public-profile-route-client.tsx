"use client";

import { useSearchParams } from "next/navigation";

import { MobileShell } from "@/components/mobile-shell";
import { PublicProfileClient } from "@/components/public-profile-client";
import { useMockStore } from "@/hooks/use-mock-store";
import { getPostsByAuthor } from "@/lib/mock-data";
import { getAllCircles, getProfileById, isOfficialCircle } from "@/lib/mock-store";

export function LocalPublicProfileRouteClient() {
  const params = useSearchParams();
  const { state } = useMockStore();
  const userId = params.get("userId") ?? "";
  const profile = getProfileById(state, userId);

  if (!profile) return <div className="mx-auto max-w-[520px] p-6 text-center text-sm text-muted-foreground">没有找到这位同学。</div>;
  const joinedCircles = getAllCircles(state).filter(
    (circle) => profile.joinedCircleSlugs.includes(circle.slug) && !isOfficialCircle(circle),
  );
  return <MobileShell><PublicProfileClient initialProfile={profile} joinedCircles={joinedCircles} authorPosts={getPostsByAuthor(profile.id)} /></MobileShell>;
}
