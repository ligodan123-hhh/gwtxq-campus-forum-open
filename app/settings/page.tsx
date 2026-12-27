import type { Metadata } from "next";

import { MobileShell } from "@/components/mobile-shell";
import { SettingsClient } from "@/components/settings-client";
import { currentUserProfile } from "@/lib/mock-data";

export const metadata: Metadata = {
  title: "设置 - 校园同学圈",
};

export default function SettingsPage() {
  return (
    <MobileShell mainClassName="space-y-0">
      <SettingsClient initialProfile={currentUserProfile} />
    </MobileShell>
  );
}
