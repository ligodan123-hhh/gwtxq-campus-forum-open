import { Expo, type ExpoPushMessage, type ExpoPushTicket } from "expo-server-sdk";
import { isRemotePushAllowed, type NotificationPreferences } from "../../notification-preferences.ts";
import {
  createJpushTransport,
  isJpushRegistrationId,
  jpushConfigured,
  toJpushMessage,
  type JpushTransport,
} from "./jpush.ts";

/**
 * Server-side push sender built on `expo-server-sdk`.
 *
 * The app registers an **Expo Push token** (`ExponentPushToken[...]`) via
 * `POST /api/push-tokens`. This module turns in-app events (like / comment /
 * reply / direct message) into push notifications by:
 *   1. resolving the recipient's registered Expo tokens from `push_tokens`,
 *   2. building an Expo push message (title / body / route `data` / sound),
 *   3. sending through the Expo push API with bounded retries, and
 *   4. cleaning up tokens that Expo reports as `DeviceNotRegistered`.
 *
 * Design notes
 * ------------
 * - This file imports only the published SDK. The database-backed token store
 *   (`./db-store.ts`) is resolved lazily on first send, so the pure delivery /
 *   retry / cleanup logic can be unit-tested under plain `node --test` with an
 *   injected `store` and `transport` (see `scripts/local/push-sender.test.mjs`)
 *   without a database, network, or the `@/` path alias.
 * - The global kill switch is `PUSH_ENABLED`. When it is falsy the sender only
 *   logs what it *would* send — safe for local development and staging.
 * - Routes call the fire-and-forget `notifyUserPush(...)` /
 *   `notifyUsersPush(...)` wrappers; those never throw into the request path.
 *   `deliverPushToUser` remains available when a caller needs the result.
 */

export type PushRouteScreen = "post-detail" | "conversation" | "notifications";

/** Route payload attached to every push so the app can deep-link on tap. */
export type PushRouteData = {
  screen: PushRouteScreen;
  postId?: string;
  conversationId?: string;
};

export type PushPayload = {
  title: string;
  body?: string;
  data?: PushRouteData;
  /**
   * Coarse notification category used for best-effort per-user throttling.
   * Two pushes to the same user with the same category within
   * `THROTTLE_WINDOW_MS` are collapsed to the first one.
   */
  category?: string;
};

export type PushSendResult = {
  /** Tokens we attempted to address (after format validation). */
  requested: number;
  /** Tickets that came back `status: ok`. */
  sent: number;
  /**
   * Tokens we skipped without sending (unregistered-format, throttled, or
   * produced a non-`ok` ticket that was not a hard device error).
   */
  skipped: number;
  /** Tokens Expo reported as `DeviceNotRegistered` (removed from the DB). */
  invalidTokens: string[];
  /** True when the global switch was off and we only logged. */
  disabled: boolean;
};

type RuntimeEnvironment = Record<string, string | undefined>;

type PushLogger = {
  info?: (message: string, meta?: unknown) => void;
  warn?: (message: string, meta?: unknown) => void;
  error?: (message: string, meta?: unknown) => void;
};

/** Transport seam: send a batch of Expo push messages, get tickets back. */
export interface PushTransport {
  send(messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]>;
}

/** Token-store seam: look up a user's tokens and drop dead ones. */
export interface PushTokenStore {
  getNotificationPreferencesForUser(userId: string): Promise<NotificationPreferences>;
  canReceiveConversationPush(userId: string, conversationId: string): Promise<boolean>;
  getTokensForUser(userId: string): Promise<string[]>;
  removeToken(token: string): Promise<void>;
}

const THROTTLE_WINDOW_MS = 10_000;
/** Bounded retries on top of the SDK's own 429 handling. */
const RETRY_BACKOFF_MS = [500, 1_500];

const noopResult: PushSendResult = {
  requested: 0,
  sent: 0,
  skipped: 0,
  invalidTokens: [],
  disabled: false,
};

/** In-process best-effort throttle state (per Node process). */
const lastSentAt = new Map<string, number>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Global kill switch. Defaults to **off** so local dev never accidentally
 * sends real pushes. Opt in explicitly with `PUSH_ENABLED=true`.
 */
export function isPushEnabled(env: RuntimeEnvironment = process.env): boolean {
  const flag = env.PUSH_ENABLED?.trim().toLowerCase();
  return flag === "true" || flag === "1" || flag === "yes";
}

let cachedExpoClient: Expo | null = null;

/**
 * Lazily build (and cache) the Expo client. When `EXPO_ACCESS_TOKEN` is set we
 * authenticate; otherwise we run in unauthenticated mode (still works for
 * development-grade pushes, but heavily rate-limited — set the token in any
 * shared environment).
 */
export function getExpoClient(env: RuntimeEnvironment = process.env): Expo {
  if (!cachedExpoClient) {
    const accessToken = env.EXPO_ACCESS_TOKEN?.trim();
    cachedExpoClient = accessToken ? new Expo({ accessToken }) : new Expo();
  }
  return cachedExpoClient;
}

/** Reset the cached client and throttle state — only used by tests. */
export function resetPushState(): void {
  cachedExpoClient = null;
  defaultStore = null;
  lastSentAt.clear();
}

/** Default transport: chunk messages and send each chunk through the SDK. */
export function createExpoTransport(client: Expo): PushTransport {
  return {
    async send(messages) {
      const chunks = client.chunkPushNotifications(messages);
      const tickets: ExpoPushTicket[] = [];
      for (const chunk of chunks) {
        tickets.push(...(await client.sendPushNotificationsAsync(chunk)));
      }
      return tickets;
    },
  };
}

// --- Default token store (DB-backed, resolved lazily) ---------------------
//
// Kept behind a lazy dynamic import so unit tests that inject their own store
// never load the (drizzle-backed) DB module. Relative path: resolves under both
// the Next.js runtime and plain Node.

let defaultStore: PushTokenStore | null = null;

async function resolveDefaultPushTokenStore(): Promise<PushTokenStore> {
  if (!defaultStore) {
    const mod = await import("./db-store.ts");
    defaultStore = mod.databasePushTokenStore;
  }
  return defaultStore;
}

/** Allow tests / runtime wiring to override the default store. */
export function setDefaultPushTokenStore(store: PushTokenStore | null): void {
  defaultStore = store;
}

function isThrottled(userId: string, category: string | undefined): boolean {
  const key = `${userId}:${category ?? "default"}`;
  const now = Date.now();
  const previous = lastSentAt.get(key);
  if (previous !== undefined && now - previous < THROTTLE_WINDOW_MS) {
    return true;
  }
  lastSentAt.set(key, now);
  return false;
}

async function sendWithRetry(
  transport: PushTransport,
  messages: ExpoPushMessage[],
): Promise<ExpoPushTicket[]> {
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      return await transport.send(messages);
    } catch (error) {
      if (attempt >= RETRY_BACKOFF_MS.length) throw error;
      await sleep(RETRY_BACKOFF_MS[attempt]);
      attempt += 1;
    }
  }
}

export type DeliverPushOptions = {
  now?: Date;
  env?: RuntimeEnvironment;
  transport?: PushTransport;
  /** Inject in tests, or to swap the JPush endpoint. */
  jpushTransport?: JpushTransport;
  store?: PushTokenStore;
  logger?: PushLogger;
};

/**
 * Resolve the recipient's tokens and deliver a single push. Never throws for
 * expected delivery failures (network / provider errors are logged and
 * reported as `skipped`); only throws for a broken token store.
 */
export async function deliverPushToUser(
  userId: string,
  payload: PushPayload,
  options: DeliverPushOptions = {},
): Promise<PushSendResult> {
  const env = options.env ?? process.env;
  const logger = options.logger ?? console;
  const title = payload.title?.trim();
  if (!userId || !title) return { ...noopResult };

  const store = options.store ?? (await resolveDefaultPushTokenStore());
  const preferences = await store.getNotificationPreferencesForUser(userId);
  if (!isRemotePushAllowed(preferences, payload.category, options.now)) return { ...noopResult };
  if (payload.data?.conversationId && !await store.canReceiveConversationPush(userId, payload.data.conversationId)) return { ...noopResult };
  const tokens = await store.getTokensForUser(userId);
  // Two channels: Expo/FCM for devices with Google Play services, JPush for
  // mainland Android phones that have none. Tokens are routed by their format.
  const expoTokens = tokens.filter((token) => Expo.isExpoPushToken(token));
  const jpushTokens = tokens.filter((token) => isJpushRegistrationId(token));
  const jpushActive = jpushTokens.length > 0 && jpushConfigured(env);
  if (expoTokens.length === 0 && !jpushActive) {
    logger.info?.("[push] no active token", { userId, known: tokens.length });
    return { ...noopResult, skipped: tokens.length };
  }

  const requestedCount = expoTokens.length + (jpushActive ? jpushTokens.length : 0);
  if (!isPushEnabled(env)) {
    logger.info?.("[push:disabled] would send", {
      userId,
      tokens: requestedCount,
      title,
      body: payload.body?.trim(),
      data: payload.data,
    });
    return { ...noopResult, requested: requestedCount, disabled: true };
  }
  if (isThrottled(userId, payload.category)) {
    logger.info?.("[push] throttled", { userId, category: payload.category });
    return { ...noopResult, requested: requestedCount, skipped: requestedCount };
  }

  const privateMessage = payload.data?.screen === "conversation" || payload.category === "dm" || payload.category === "mention";
  const messages: ExpoPushMessage[] = expoTokens.map((token) => ({
    to: token,
    // OS-queued notifications can outlive logout; private previews carry no UGC or sender.
    title: privateMessage ? "校园同学圈" : title,
    body: privateMessage
      ? "你有一条新消息，请打开应用查看。" : payload.body?.trim() || undefined,
    sound: "default",
    data: { ...(payload.data ?? {}), ...(payload.category ? { category: payload.category } : {}), recipientId: userId },
  }));

  const invalidTokens: string[] = [];
  let sent = 0;
  let skipped = jpushTokens.length > 0 && !jpushActive ? jpushTokens.length : 0;

  if (messages.length > 0) {
    const transport =
      options.transport ?? createExpoTransport(getExpoClient(env));
    let tickets: ExpoPushTicket[] = [];
    try {
      tickets = await sendWithRetry(transport, messages);
    } catch (error) {
      logger.error?.("[push] delivery failed", { userId, error: String(error) });
    }

    tickets.forEach((ticket, index) => {
      if (ticket.status === "ok") {
        sent += 1;
        return;
      }
      const code = ticket.details?.error;
      const token = expoTokens[index];
      if (code === "DeviceNotRegistered" && token) {
        invalidTokens.push(token);
        store
          .removeToken(token)
          .catch((error) =>
            logger.error?.("[push] failed to drop dead token", {
              token,
              error: String(error),
            }),
          );
        return;
      }
      // DeveloperError / MessageTooBig / InvalidCredentials are not retryable by
      // us; ProviderError / MessageRateExceeded already had our retries + the
      // SDK's own backoff. Count them as skipped and surface in the log.
      skipped += 1;
      logger.warn?.("[push] ticket error", { userId, code, message: ticket.message });
    });
  }

  if (jpushActive) {
    const jpushTransport = options.jpushTransport ?? createJpushTransport(env);
    try {
      const outcome = await jpushTransport.send(jpushTokens, toJpushMessage(payload, userId));
      sent += outcome.sent;
      skipped += outcome.skipped;
      invalidTokens.push(...outcome.invalidTokens);
    } catch (error) {
      logger.error?.("[push] jpush delivery failed", { userId, error: String(error) });
      skipped += jpushTokens.length;
    }
  }

  return {
    requested: requestedCount,
    sent,
    skipped,
    invalidTokens,
    disabled: false,
  };
}

/**
 * Fire-and-forget push for use inside route handlers. Resolves the recipient's
 * tokens after the DB transaction has committed and never rejects into the
 * request path — a push failure must not break the underlying action.
 */
export function notifyUserPush(userId: string, payload: PushPayload): void {
  deliverPushToUser(userId, payload).catch((error) => {
    console.error("[push] uncaught delivery error", userId, error);
  });
}

/**
 * Batch fire-and-forget push to many recipients (system announcements, badge
 * grants). Each recipient is throttled / cleaned up independently.
 */
export function notifyUsersPush(userIds: string[], payload: PushPayload): void {
  for (const userId of userIds) {
    notifyUserPush(userId, payload);
  }
}
