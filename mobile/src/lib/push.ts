import Constants from "expo-constants";
import { jpushAvailable } from "@/lib/jpush";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { api } from "@/api/client";
import { getCachedToken, readLogoutIntent } from "@/auth/token-store";
import { getJpushRegistrationId } from "@/lib/jpush";
import { resolveHref, type ResolvedTarget } from "@/lib/navigation";
import { isRemotePushAllowed, type NotificationPreferences } from "../../../lib/notification-preferences";

/**
 * Push-notification wiring (2.0).
 *
 * Responsibilities:
 *  1. Configure the foreground handler so a Push arriving while the app is
 *     open still surfaces as a heads-up alert (no sound/badge — those stay off
 *     for in-app chatter).
 *  2. On Android, register a default notification channel (POST_NOTIFICATIONS
 *     on Android 13+ is requested lazily by requestPermissionsAsync).
 *  3. Request permission and upload the Expo Push token to the authenticated
 *     backend. Keep its identity in SecureStore so logout can revoke this
 *     device before the bearer session is cleared.
 *
 * Tap-to-route: the payload is expected to carry one of:
 *   - { type: "post", postId }
 *   - { type: "conversation", conversationId, title? }
 *   - { type: "notification" }  -> opens the Messages tab on the notif pane
 *   - { href: "/posts/..." }    -> resolved by the existing lib/navigation
 */

export type PushRoute = ResolvedTarget | { name: "Messages"; params?: { initialTab?: "chat" | "notifications" | "contacts" } };

const ANDROID_CHANNEL_ID = "default";
const PUSH_TOKEN_KEY = "campus.mobile.push-token";
const PUSH_SESSION_KEY = "campus.mobile.push-session";
type PushSession = { bearerToken: string; pushToken?: string; revoking?: boolean; proofId?: string };
let pushSession: PushSession | null = null;
let pendingPersistence: Promise<void> | null = null;
let revocation: {
  proof: PushSession;
  promise: Promise<void>;
  onAck: Array<() => Promise<void>>;
  accepting: boolean;
} | null = null;
let logoutBarrier: Promise<void> | null = null;
let registrationEpoch = 0;
let activeToken: string | null = null;
let pendingUpload: Promise<unknown> | null = null;
let registration: { epoch: number; promise: Promise<string | null> } | null = null;
let foregroundPreferences: NotificationPreferences | null = null;
let foregroundRecipientId: string | null = null;
let activeConversationId: string | null = null;

/** 当前正停留在某个会话时，该会话的新消息不再弹系统横幅（抖音式应用内处理）。 */
export function setActivePushConversationId(id: string | null) {
  activeConversationId = id;
}

export function setForegroundNotificationPreferences(preferences: NotificationPreferences | null, recipientId?: string) {
  foregroundPreferences = preferences;
  foregroundRecipientId = preferences && recipientId ? recipientId : null;
}

/** Install the foreground handler. Idempotent; call once at app start. */
export function configureNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async notification => {
      const data = notification.request.content.data;
      const inThisConversation = typeof data?.conversationId === "string" && data.conversationId === activeConversationId;
      const shouldShow = !inThisConversation && Boolean(foregroundPreferences && foregroundRecipientId && data?.recipientId === foregroundRecipientId && isRemotePushAllowed(foregroundPreferences,
        typeof data?.category === "string" ? data.category :
          data?.screen === "conversation" ? "dm" : undefined));
      return {
        shouldShowBanner: shouldShow,
        shouldShowList: shouldShow,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    },
  });
}

/** Android requires an explicit channel; no-op on iOS. */
export async function setupAndroidChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: "校园同学圈通知",
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#1FA38D",
    });
  } catch {
    // Channel registration must never block app boot.
  }
}

/**
 * Ask for permission, fetch the Expo Push token and hand it to the backend.
 * Resolves to the token string (or null when permission was denied / on
 * unsupported builds, or the backend did not acknowledge registration).
 */
export function registerForPushNotificationsAsync(): Promise<string | null> {
  if (registration?.epoch === registrationEpoch) return registration.promise;
  const current = { epoch: registrationEpoch, promise: registerToken(registrationEpoch) };
  registration = current;
  void current.promise.finally(() => { if (registration === current) registration = null; });
  return current.promise;
}

async function registerToken(epoch: number): Promise<string | null> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId && !jpushAvailable()) return null;
  let jpushTask: Promise<string | null> | null = null;
  let expoToken: string | null = null;
  try {
    await retryPendingPushRevocationAsync();
    const bearerToken = getCachedToken();
    if (!bearerToken || epoch !== registrationEpoch) return null;
    // Android 13 needs a channel before asking for notification permission.
    await setupAndroidChannel();
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== "granted") {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== "granted") return null;

    // Android phones without Google Play services cannot get an Expo token, so
    // the JPush registration is started in parallel and must not be aborted by
    // an Expo-side failure.
    jpushTask = registerJpushChannelAsync(epoch, bearerToken);

    try {
      if (!projectId) return await jpushTask;
      const token = await Notifications.getExpoPushTokenAsync({ projectId });
      if (epoch !== registrationEpoch) return null;
      activeToken = token.data;
      // Persist the session before sending: a timeout can still commit remotely.
      pushSession = { bearerToken, pushToken: token.data };
      const persistence = SecureStore.setItemAsync(PUSH_SESSION_KEY, JSON.stringify(pushSession))
        .then(() => SecureStore.setItemAsync(PUSH_TOKEN_KEY, token.data));
      pendingPersistence = persistence;
      try { await persistence; } finally { if (pendingPersistence === persistence) pendingPersistence = null; }
      if (epoch !== registrationEpoch) return null;
      const upload = api.post("/api/push-tokens", {
        token: token.data,
        platform: Platform.OS,
        deviceId: Platform.OS,
      }, { timeoutMs: 5_000, bearerToken });
      pendingUpload = upload;
      try { await upload; } finally { if (pendingUpload === upload) pendingUpload = null; }
      expoToken = token.data;
    } catch {
      // No Google Play services / FCM credentials: Expo cannot mint a token.
      // The parallel JPush registration below is the domestic delivery channel
      // and must still satisfy the opt-in, otherwise push stays dead on exactly
      // the phones it was built for.
    }
    const jpushId = await jpushTask;
    if (epoch !== registrationEpoch) return null;
    return expoToken ?? jpushId;
  } catch {
    // Most likely: a dev build without FCM credentials, or an unsupported
    // simulator. Reporting is not actionable for the user.
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn("[push] token registration unavailable");
    }
    return jpushTask ? await jpushTask.catch(() => null) : null;
  }
}

/**
 * Upload the JPush registration id as a second channel token. Mainland Android
 * builds have no Google Play services, so this is the only channel that can
 * reach them; failures are swallowed because push is best-effort.
 */
async function registerJpushChannelAsync(epoch: number, bearerToken: string): Promise<string | null> {
  try {
    const registrationId = await getJpushRegistrationId();
    if (!registrationId || epoch !== registrationEpoch) return null;
    await api.post("/api/push-tokens", {
      token: registrationId,
      platform: "android",
      deviceId: "android-jpush",
    }, { timeoutMs: 5_000, bearerToken });
    return registrationId;
  } catch {
    // The Expo/FCM channel may still work; a JPush failure is not user-visible.
    return null;
  }
}

/**
 * Revoke this device and its mobile session in one server transaction.
 * The server serializes registration against logout, including an upload
 * that commits after the client has timed out. Keep the old credentials until ACK.
 */
export async function unregisterPushNotificationsAsync(boundProofId: string | null = null, onProofPersisted?: (proofId: string) => Promise<void>, onFinalAck?: () => Promise<void>): Promise<boolean> {
  foregroundPreferences = null;
  foregroundRecipientId = null;
  registrationEpoch += 1;
  const previousBarrier = logoutBarrier;
  let releaseBarrier!: () => void;
  const barrier = new Promise<void>(resolve => { releaseBarrier = resolve; });
  logoutBarrier = barrier;
  try {
    await previousBarrier;
    // Finish any background cleanup before binding its proof to this logout.
    await revocation?.promise;
    return await unregisterPushNotificationsLocked(boundProofId, onProofPersisted, onFinalAck);
  } finally {
    if (logoutBarrier === barrier) logoutBarrier = null;
    releaseBarrier();
  }
}

async function unregisterPushNotificationsLocked(boundProofId: string | null, onProofPersisted?: (proofId: string) => Promise<void>, onFinalAck?: () => Promise<void>): Promise<boolean> {
  await pendingUpload?.catch(() => undefined);
  await pendingPersistence?.catch(() => undefined);
  const bearerToken = getCachedToken();
  const previous = await readPushSession();
  let retired = false;
  if (boundProofId) {
    if (previous?.proofId !== boundProofId) return false;
    // The memory mirror must not conceal an overwritten or missing proof.
    if (await SecureStore.getItemAsync(PUSH_SESSION_KEY) !== JSON.stringify(previous)) return false;
  }
  if (!bearerToken && !boundProofId) return false;
  if (previous && (previous.revoking || previous.bearerToken !== bearerToken)) {
    // A retry can bind a proof that was saved before the marker write failed.
    if (previous.bearerToken === bearerToken && previous.proofId) {
      try {
        if (await SecureStore.getItemAsync(PUSH_SESSION_KEY) === JSON.stringify(previous)) await onProofPersisted?.(previous.proofId);
      } catch { /* remote revocation must still be attempted */ }
    }
    const isFinal = !bearerToken || previous.bearerToken === bearerToken;
    await revokePushSession(previous, isFinal ? onFinalAck : undefined);
    retired = true;
    if (isFinal) return true;
  }
  if (!bearerToken) return retired;
  const token = activeToken ?? await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
  // This identifier links two local records; it is not a credential or secret.
  const proofId = `${Date.now().toString(36)}-${Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join("")}`;
  pushSession = { bearerToken, ...(token ? { pushToken: token } : {}), revoking: true, proofId };
  // A write failure must not suppress the remote attempt; the caller retains
  // the bearer and the separate logout intent until it receives an ACK.
  try {
    const serialized = JSON.stringify(pushSession);
    await SecureStore.setItemAsync(PUSH_SESSION_KEY, serialized);
    if (await SecureStore.getItemAsync(PUSH_SESSION_KEY) === serialized) await onProofPersisted?.(proofId);
  } catch { /* keep in memory; still attempt remote revocation */ }
  await revokePushSession(pushSession, onFinalAck);
  return true;
}

async function readPushSession(): Promise<PushSession | null> {
  if (pushSession) return pushSession;
  const stored = await SecureStore.getItemAsync(PUSH_SESSION_KEY);
  if (!stored) return null;
  const parsed = JSON.parse(stored) as PushSession;
  if (typeof parsed.bearerToken !== "string" || !parsed.bearerToken) throw new Error("设备通知撤销凭据无效，请重试。");
  pushSession = parsed;
  return parsed;
}

async function revokePushSession(proof: PushSession, onAck?: () => Promise<void>): Promise<void> {
  if (revocation) {
    const existing = revocation;
    if (existing.accepting && existing.proof.bearerToken === proof.bearerToken && existing.proof.proofId === proof.proofId) {
      if (onAck) existing.onAck.push(onAck);
      return existing.promise;
    }
    // An unrelated or already-cleaning operation cannot acknowledge this one.
    await existing.promise;
    throw new Error("设备通知撤销状态已变化，请重试。");
  }
  const job = { proof, promise: Promise.resolve(), onAck: onAck ? [onAck] : [], accepting: true };
  const current = (async () => {
    const ack = await api.post<{ loggedOut: boolean }>("/api/auth/mobile/logout", { ...(proof.pushToken ? { pushToken: proof.pushToken } : {}) },
      { timeoutMs: 5_000, bearerToken: proof.bearerToken });
    if (!ack?.loggedOut) throw new Error("设备通知撤销未确认，请重试。");
    job.accepting = false;
    // Every joined logout commits its acknowledgement before proof deletion.
    for (const commit of job.onAck) await commit();
    // An overlapping logout must bind and confirm this proof itself.
    if (!job.onAck.length && await readLogoutIntent()) return;
    await clearRevokedPushProof();
  })();
  job.promise = current;
  revocation = job;
  try { await current; } finally { if (revocation === job) revocation = null; }
}

/** Finish local cleanup after the logout acknowledgement is durable. */
export async function clearRevokedPushProof(): Promise<void> {
  await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  await SecureStore.deleteItemAsync(PUSH_SESSION_KEY);
  if (await SecureStore.getItemAsync(PUSH_TOKEN_KEY) !== null || await SecureStore.getItemAsync(PUSH_SESSION_KEY) !== null) throw new Error("设备通知凭据清理未确认。");
  activeToken = null;
  pushSession = null;
}

/** Run before login/restore even if the next account has notifications disabled. */
export async function retryPendingPushRevocationAsync(): Promise<void> {
  for (;;) {
    await logoutBarrier;
    const intent = await readLogoutIntent();
    if (logoutBarrier) continue;
    if (intent) throw new Error("退出尚未完成，请重试。");
    const proof = await readPushSession();
    // Logout may start while storage is being read; do not delete its proof.
    if (logoutBarrier) continue;
    if (proof && (proof.revoking || proof.bearerToken !== getCachedToken())) {
      await revokePushSession(proof);
    }
    return;
  }
}

/**
 * Turn a notification response's `data` payload into a navigation route.
 * Unknown payloads fall through to opening the Messages tab.
 */
export function parsePushRoute(data: Record<string, unknown> | undefined): PushRoute {
  if (!data) return { name: "Messages" };

  const href = typeof data.href === "string" ? data.href : null;
  if (href) return resolveHref(href) ?? { name: "Messages" };

  // Current server payloads use screen; type remains compatible with older pushes.
  const screen = typeof data.screen === "string" ? data.screen : data.type;
  if ((screen === "post-detail" || screen === "post") && typeof data.postId === "string") {
    return resolveHref(`/posts/${encodeURIComponent(data.postId)}`) ?? { name: "Messages" };
  }
  if (screen === "conversation" && typeof data.conversationId === "string") {
    return resolveHref(`/conversations/${encodeURIComponent(data.conversationId)}`) ?? { name: "Messages" };
  }
  // 互动/系统/公告类通知直达消息页的通知 tab（抖音式）。
  if (screen === "notification" || typeof data.notificationId === "string") {
    return { name: "Messages", params: { initialTab: "notifications" } };
  }
  return { name: "Messages" };
}
