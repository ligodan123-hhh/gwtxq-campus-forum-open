export type PwaInstallStatus =
  | "checking"
  | "available"
  | "prompting"
  | "accepted"
  | "installed"
  | "manual"
  | "cancelled"
  | "error";

export type PwaInstallEnvironment =
  | "android"
  | "ios-safari"
  | "ios-other"
  | "desktop";

export type PwaInstallState = {
  status: PwaInstallStatus;
  canPrompt: boolean;
  environment?: PwaInstallEnvironment;
  message?: string;
};

export function detectPwaInstallEnvironment(input: {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}): PwaInstallEnvironment {
  const { userAgent, platform = "", maxTouchPoints = 0 } = input;
  const ios =
    /iPad|iPhone|iPod/u.test(userAgent) ||
    (platform === "MacIntel" && maxTouchPoints > 1);
  if (!ios) {
    return /Android/u.test(userAgent) ? "android" : "desktop";
  }

  const safari =
    /Version\/[\d.]+.*Mobile\/\S+.*Safari\//u.test(userAgent) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|MQQBrowser|MicroMessenger/u.test(
      userAgent,
    );
  return safari ? "ios-safari" : "ios-other";
}
