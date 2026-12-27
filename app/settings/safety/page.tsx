import type { Metadata } from "next";

import { MobileShell } from "@/components/mobile-shell";
import { SafetyCenterClient } from "@/components/safety-center-client";

export const metadata: Metadata = {
  title: "安全与反馈 - 校园同学圈",
};

export default function SafetySettingsPage() {
  return (
    <MobileShell mainClassName="space-y-0">
      <SafetyCenterClient />
    </MobileShell>
  );
}
