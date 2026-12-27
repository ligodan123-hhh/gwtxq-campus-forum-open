import type { ReactNode } from "react";

import { MobileShell } from "@/components/mobile-shell";

export function MessageCenterView({
  navigation,
  children,
  feedback,
  overlays,
}: {
  navigation: ReactNode;
  children: ReactNode;
  feedback?: ReactNode;
  overlays?: ReactNode;
}) {
  return (
    <MobileShell mainClassName="space-y-5 pt-1">
      <div
        data-testid="message-center-view"
        className="grid min-w-0 gap-5"
      >
        {navigation}
        {children}
        {feedback}
        {overlays}
      </div>
    </MobileShell>
  );
}
