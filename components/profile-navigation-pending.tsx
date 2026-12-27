"use client";

import { useLinkStatus } from "next/link";

import { cn } from "@/lib/utils";

export function ProfileNavigationPending({
  variant = "line",
}: {
  variant?: "avatar" | "line";
}) {
  const { pending } = useLinkStatus();

  return (
    <span
      aria-hidden="true"
      data-profile-navigation-pending={pending ? "true" : "false"}
      className={cn(
        "pointer-events-none absolute transition-opacity delay-75 duration-150",
        pending ? "visible opacity-100" : "invisible opacity-0",
        variant === "avatar"
          ? "inset-0 grid place-items-center rounded-[inherit] bg-background/55"
          : "inset-x-0 bottom-0 h-0.5 rounded-full bg-primary",
      )}
    >
      {variant === "avatar" ? (
        <span className="size-3.5 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
      ) : null}
    </span>
  );
}
