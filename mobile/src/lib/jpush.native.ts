import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * JPush (极光推送) registration — the channel for mainland Android phones,
 * which usually ship without Google Play services and therefore cannot receive
 * Expo/FCM pushes.
 *
 * The SDK is loaded lazily so iOS/web bundles and dev builds without the native
 * module keep working: every failure path returns `null` instead of throwing.
 * `getRegistrationID` often returns an empty string for a few seconds after
 * `init`, so we poll with a bounded deadline instead of trusting the first call.
 */

const JPUSH_APP_KEY = (() => {
  const extra = Constants.expoConfig?.extra as { jpushAppKey?: unknown } | undefined;
  return typeof extra?.jpushAppKey === "string" ? extra.jpushAppKey.trim() : "";
})();

let initialized = false;

export type JpushNotificationEvent = {
  messageID?: string;
  extras?: Record<string, unknown>;
  notificationEventType?: "notificationArrived" | "notificationOpened";
};

type JPushSdk = {
  init: (options: { appKey: string; channel?: string }) => void;
  getRegistrationID: (callback: (result: { registerID?: string }) => void) => void;
  addNotificationListener: (callback: (event: JpushNotificationEvent) => void) => void;
  removeListener: (callback: (event: JpushNotificationEvent) => void) => void;
};

function loadSdk(): JPushSdk | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require("jpush-react-native");
    return (loaded?.default ?? loaded) as JPushSdk;
  } catch {
    return null;
  }
}

export function jpushAvailable(): boolean {
  return Platform.OS === "android" && JPUSH_APP_KEY.length > 0;
}

export function addJpushNotificationOpenListener(
  callback: (event: JpushNotificationEvent) => void,
): () => void {
  if (!jpushAvailable()) return () => undefined;
  const sdk = loadSdk();
  if (!sdk) return () => undefined;
  const listener = (event: JpushNotificationEvent) => {
    if (event?.notificationEventType === "notificationOpened") callback(event);
  };
  try {
    sdk.addNotificationListener(listener);
    return () => sdk.removeListener(listener);
  } catch {
    return () => undefined;
  }
}

export async function getJpushRegistrationId(timeoutMs = 8_000): Promise<string | null> {
  if (!jpushAvailable()) return null;
  const sdk = loadSdk();
  if (!sdk) return null;
  try {
    if (!initialized) {
      sdk.init({ appKey: JPUSH_APP_KEY, channel: "developer-default" });
      initialized = true;
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const registrationId = await new Promise<string | null>(resolve => {
        try {
          sdk.getRegistrationID(result => {
            const value = typeof result?.registerID === "string" ? result.registerID.trim() : "";
            resolve(value.length > 0 ? value : null);
          });
        } catch {
          resolve(null);
        }
      });
      if (registrationId) return registrationId;
      await new Promise(resolve => setTimeout(resolve, 700));
    }
    return null;
  } catch {
    return null;
  }
}
