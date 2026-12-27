import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type MobileShellProps = {
  children: ReactNode;
  sidebar?: ReactNode;
  className?: string;
  mainClassName?: string;
};

export function MobileShell({
  children,
  sidebar,
  className,
  mainClassName,
}: MobileShellProps) {
  return (
    <div
      className={cn(
        "mx-auto grid w-full max-w-[1180px] gap-5 lg:grid-cols-[minmax(0,520px)_320px] lg:justify-center",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto w-full max-w-[520px] min-w-0 space-y-4 lg:mx-0",
          mainClassName,
        )}
      >
        {children}
      </div>
      {sidebar ? (
        <aside className="hidden w-full max-w-[320px] min-w-0 space-y-4 lg:block">{sidebar}</aside>
      ) : null}
    </div>
  );
}
