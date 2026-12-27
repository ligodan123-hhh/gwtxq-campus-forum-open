import { headers } from "next/headers";

import { withApi } from "@/lib/server/api-response";
import { isRegistrationOpen } from "@/lib/runtime-config";
import { emailDeliveryAvailable } from "@/lib/server/email-delivery";
import { getPlatformRuntimeState } from "@/lib/server/platform-runtime";
import { decodeEmergencyHeaderText } from "@/lib/emergency-header";
import {
  affectedFeaturesForMode,
  platformRuntimeModeLabels,
  type PlatformRuntimeMode,
} from "@/lib/platform-runtime";

export async function GET() {
  return withApi(async () => {
    const requestHeaders = await headers();
    const state = await getPlatformRuntimeState({ fresh: true });
    const emergencyHeader = requestHeaders.get("x-emergency-mode");
    const emergencyMode: PlatformRuntimeMode | null =
      emergencyHeader === "maintenance" || emergencyHeader === "read_only"
        ? emergencyHeader
        : null;
    const mode = emergencyMode ?? state.mode;
    const announcement = emergencyMode
      ? decodeEmergencyHeaderText(
          requestHeaders.get("x-emergency-announcement-b64"),
        ) ||
        (emergencyMode === "read_only"
          ? "平台当前为只读模式，浏览不受影响，提交功能暂时关闭。"
          : "平台正在进行安全维护，请稍后再试。")
      : state.announcement;
    const expectedRecoveryAt = emergencyMode
      ? requestHeaders.get("x-emergency-recovery-at") || null
      : state.expectedRecoveryAt;
    return {
      mode,
      statusLabel: emergencyMode
        ? platformRuntimeModeLabels[emergencyMode]
        : state.statusLabel,
      announcement,
      expectedRecoveryAt,
      updatedAt: emergencyMode
        ? requestHeaders.get("x-emergency-updated-at") || state.updatedAt
        : state.updatedAt,
      affectedFeatures: emergencyMode
        ? affectedFeaturesForMode(emergencyMode)
        : state.affectedFeatures,
      registrationOpen:
        mode === "normal" &&
        isRegistrationOpen() &&
        emailDeliveryAvailable() &&
        !state.affectedFeatures.includes("registration"),
    };
  });
}
