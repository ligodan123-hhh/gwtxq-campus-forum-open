import type { PushPayload } from "./sender.ts";

/**
 * JPush (极光推送) delivery — the domestic Android channel.
 *
 * FCM only reaches devices with Google Play services installed, which most
 * mainland Android phones do not have. The app therefore also registers a
 * JPush *registration id*; those ids are delivered through JPush's REST API
 * here while `ExponentPushToken[...]` ids keep going through Expo/FCM.
 *
 * This module contains no I/O of its own beyond the injected `fetch`, so the
 * routing / payload / auth logic is unit-testable without a network or a DB
 * (see `scripts/local/push-jpush.test.mjs`).
 */

export const JPUSH_PUSH_ENDPOINT = "https://api.jpush.cn/v3/push";

type RuntimeEnvironment = Record<string, string | undefined>;

/** A JPush registration id is a short alphanumeric string, e.g. `1a2b3c4d5e6`. */
const JPUSH_REGISTRATION_ID = /^[0-9a-zA-Z]{8,32}$/;

export function isJpushRegistrationId(token: string): boolean {
  if (!token) return false;
  if (token.startsWith("ExponentPushToken[") || token.startsWith("ExpoPushToken[")) return false;
  return JPUSH_REGISTRATION_ID.test(token);
}

export function jpushConfigured(env: RuntimeEnvironment = process.env): boolean {
  return Boolean(env.JPUSH_APP_KEY?.trim() && env.JPUSH_MASTER_SECRET?.trim());
}

export function buildJpushAuthorization(env: RuntimeEnvironment = process.env): string {
  const appKey = env.JPUSH_APP_KEY?.trim() ?? "";
  const masterSecret = env.JPUSH_MASTER_SECRET?.trim() ?? "";
  return `Basic ${Buffer.from(`${appKey}:${masterSecret}`).toString("base64")}`;
}

export type JpushMessage = {
  title: string;
  body?: string;
  data?: Record<string, unknown>;
};

export type JpushPayloadBody = {
  platform: "android";
  audience: { registration_id: string[] };
  notification: { android: { alert: string; title: string; extras: Record<string, unknown> } };
  options: { time_to_live: number; apns_production: boolean };
};

/** JPush accepts at most 1000 registration ids per push request. */
export const JPUSH_MAX_AUDIENCE = 1000;

export function buildJpushPayload(tokens: string[], message: JpushMessage): JpushPayloadBody {
  const audience = tokens.slice(0, JPUSH_MAX_AUDIENCE);
  return {
    platform: "android",
    audience: { registration_id: audience },
    notification: {
      android: {
        // JPush shows `alert` as the notification body; `title` is the bold line.
        alert: message.body?.trim() || message.title,
        title: message.title,
        extras: message.data ?? {},
      },
    },
    options: { time_to_live: 86_400, apns_production: false },
  };
}

export type JpushSendOutcome = {
  requested: number;
  sent: number;
  skipped: number;
  /** JPush does not report per-token invalid ids synchronously; always empty. */
  invalidTokens: string[];
};

export interface JpushTransport {
  send(tokens: string[], message: JpushMessage): Promise<JpushSendOutcome>;
}

type FetchLike = (input: string, init: {
  method: string;
  headers: Record<string, string>;
  body: string;
}) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/**
 * Real transport: POST to JPush's v3 push endpoint with HTTP basic auth.
 * Failures are reported as `skipped` instead of thrown so one channel outage
 * never breaks the notification path.
 */
export function createJpushTransport(
  env: RuntimeEnvironment = process.env,
  fetchImpl?: FetchLike,
): JpushTransport {
  return {
    async send(tokens, message) {
      const requested = Math.min(tokens.length, JPUSH_MAX_AUDIENCE);
      if (requested === 0) return { requested: 0, sent: 0, skipped: 0, invalidTokens: [] };
      const doFetch = fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
      if (!doFetch) return { requested, sent: 0, skipped: requested, invalidTokens: [] };
      const chunks: string[][] = [];
      for (let index = 0; index < tokens.length; index += JPUSH_MAX_AUDIENCE) {
        chunks.push(tokens.slice(index, index + JPUSH_MAX_AUDIENCE));
      }
      let sent = 0;
      let skipped = 0;
      for (const chunk of chunks) {
        try {
          const response = await doFetch(JPUSH_PUSH_ENDPOINT, {
            method: "POST",
            headers: {
              authorization: buildJpushAuthorization(env),
              "content-type": "application/json",
              accept: "application/json",
            },
            body: JSON.stringify(buildJpushPayload(chunk, message)),
          });
          if (response.ok) {
            sent += chunk.length;
          } else {
            skipped += chunk.length;
          }
        } catch {
          skipped += chunk.length;
        }
      }
      return { requested: tokens.length, sent, skipped, invalidTokens: [] };
    },
  };
}

/** Convenience wrapper used by the sender to turn a `PushPayload` into JPush shape. */
export function toJpushMessage(payload: PushPayload, recipientId: string): JpushMessage {
  const privateMessage =
    payload.data?.screen === "conversation" || payload.category === "dm" || payload.category === "mention";
  return {
    title: privateMessage ? "校园同学圈" : payload.title,
    body: privateMessage ? "你有一条新消息，请打开应用查看。" : payload.body?.trim() || undefined,
    data: {
      ...(payload.data ?? {}),
      ...(payload.category ? { category: payload.category } : {}),
      recipientId,
    },
  };
}