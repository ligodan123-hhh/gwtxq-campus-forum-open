"use client";

import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { ProfileNavigationPending } from "@/components/profile-navigation-pending";
import { cn } from "@/lib/utils";

type ProfileAvatarLinkProps = {
  profileId: string;
  initials: string;
  name: string;
  profileHref?: ComponentPropsWithoutRef<typeof Link>["href"];
  className?: string;
  labelPrefix?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<typeof Link>, "href" | "children" | "className">;

export function getProfileHref(profileId: string) {
  return profileId === "me" || profileId === "1"
    ? "/me"
    : `/profile/${encodeURIComponent(profileId)}`;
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
      {initials}
      {children}
      <ProfileNavigationPending variant="avatar" />
    </Link>
  );
}
