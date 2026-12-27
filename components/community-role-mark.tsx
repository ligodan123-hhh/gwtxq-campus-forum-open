import { Shield } from "lucide-react";

import type { CommunityRoleMarkViewModel } from "@/lib/community/types";
import { cn } from "@/lib/utils";

export function CommunityRoleMark({
  role,
  compact = false,
  className,
}: {
  role?: CommunityRoleMarkViewModel | null;
  compact?: boolean;
  className?: string;
}) {
  if (!role) return null;
  const description = `${role.scope}的${role.label}，权限只在该圈子内生效`;
  return (
    <span
      role="img"
      aria-label={description}
      title={description}
      data-community-role={role.role}
      data-community-scope={role.scope}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-[7px] border border-[var(--tint-coral-border)] bg-[var(--tint-coral)] px-1.5 text-[9px] font-bold leading-none text-[var(--tint-coral-text)]",
        className,
      )}
    >
      <Shield className="size-3" aria-hidden="true" />
      {!compact ? role.label : null}
    </span>
  );
}
