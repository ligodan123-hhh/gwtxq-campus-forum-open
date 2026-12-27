"use client";

import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { MediaImage } from "@/components/media-image";
import { ProfileNavigationPending } from "@/components/profile-navigation-pending";
import { useMockStore } from "@/hooks/use-mock-store";
import { getCurrentUserId, profiles } from "@/lib/mock-data";
import { getProfileById } from "@/lib/mock-store";
import { cn } from "@/lib/utils";

type ProfileAvatarLinkProps = {
  profileId: string;
  initials: string;
  name: string;
  profileHref?: ComponentPropsWithoutRef<typeof Link>["href"];
  className?: string;
  labelPrefix?: string;
  children?: ReactNode;
} & Omit<
  ComponentPropsWithoutRef<typeof Link>,
  "href" | "children" | "className"
>;

export function getProfileHref(profileId: string) {
  if (
    profileId === "me" ||
    profileId === getCurrentUserId() ||
    profileId === "1"
  ) {
    return "/me";
  }
  return profiles.some((profile) => profile.id === profileId)
    ? `/profile/${profileId}`
    : `/profile/local?userId=${encodeURIComponent(profileId)}`;
}

export function ProfileAvatarLink({
  profileId,
  initials,
  name,
  profileHref,
  className,
  labelPrefix = "查看主页",
  children,
  ...props
}: ProfileAvatarLinkProps) {
  const { state } = useMockStore();
  const avatarMediaId = getProfileById(state, profileId)?.avatarMediaId;
  return (
    <Link
      prefetch={false}
      href={profileHref ?? getProfileHref(profileId)}
      aria-label={`${labelPrefix}：${name}`}
      className={cn(
        "tap-feedback relative z-20 flex shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground shadow-sm transition active:scale-95",
        className,
      )}
      {...props}
    >
      {avatarMediaId ? (
        <MediaImage
          assetId={avatarMediaId}
          alt={`${name}的头像`}
          className="absolute inset-0 size-full rounded-[inherit]"
        />
      ) : (
        initials
      )}
      {children}
      <ProfileNavigationPending variant="avatar" />
    </Link>
  );
}
