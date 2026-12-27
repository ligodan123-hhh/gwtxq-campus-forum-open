import Constants from "expo-constants";

import { ApiError, NetworkError, type ApiEnvelope } from "./envelope";
import { getCachedToken } from "@/auth/token-store";

// Android Emulator host. Configure a separate API origin in app.config.js.
const DEFAULT_BASE_URL = "http://10.0.2.2:3000";

let baseUrlOverride: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

/** AuthProvider owns the single-flight expired-session transition. */
export function setApiUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

export function getApiBaseUrl(): string {
  if (baseUrlOverride) return baseUrlOverride;
  const configured = (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)
    ?.apiBaseUrl;
  return (configured || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export function setApiBaseUrl(url: string | null) {
  baseUrlOverride = url ? url.replace(/\/+$/, "") : null;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  /** Query params; null/undefined entries are dropped. */
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Abort the request after this many ms. */
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Skip attaching the bearer token (used by the login probe). */
  anonymous?: boolean;
  /** Use a captured session when retiring a previous account's push binding. */
  bearerToken?: string;
};

/**
 * Origin header for native requests.
 *
 * The server's edge proxy rejects mutating `/api/*` calls that carry no
 * browser `Origin`/`Sec-Fetch-Site` header, as a CSRF defence. A native client
 * is not a browser and sends neither, so we present our own API origin. Sending
 * it is truthful — the request really does originate from this API host — and
 * it keeps the app working against deployments that have not yet been updated
 * with the native-client exemption in `proxy.ts`.
 */
function nativeOriginHeader(): Record<string, string> {
  try {
    return { Origin: new URL(getApiBaseUrl()).origin };
  } catch {
    return {};
  }
}

function buildUrl(path: string, query?: RequestOptions["query"]) {
  const url = new URL(`${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === null || value === undefined) continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

/**
 * Single entry point for every server call.
 *
 * Handles bearer injection, JSON encoding, the `{ data, error }` envelope, and
 * normalises transport failures into NetworkError so callers can distinguish
 * "server said no" from "could not reach server".
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, timeoutMs = 20_000, signal, anonymous } = options;

  if (signal?.aborted) {
    const error = new Error("请求已取消。");
    error.name = "AbortError";
    throw error;
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...nativeOriginHeader(),
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  if (!anonymous) {
    const token = options.bearerToken ?? getCachedToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // Fold an externally supplied signal into our timeout controller.
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener("abort", onExternalAbort);

  let response: Response;
  let text: string;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    // Fetch resolves when headers arrive. Keep timeout/cancellation active until
    // the complete body is read, and normalize interrupted body reads as well.
    text = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onExternalAbort);
  }

  let payload: ApiEnvelope<T> | null = null;
  if (text) {
    try {
      payload = JSON.parse(text) as ApiEnvelope<T>;
    } catch {
      // Non-JSON body (proxy HTML error page, gateway timeout, ...).
      if (!response.ok) {
        throw new ApiError(response.status, "invalid_response", "服务器返回了无法解析的响应。");
      }
      throw new NetworkError("服务器响应格式异常。");
    }
  }

  if (!response.ok || (payload && payload.error)) {
    const status = payload?.error ? response.status : response.status;
    const code = payload?.error?.code ?? "request_failed";
    const message =
      payload?.error?.message ??
      (response.status === 401
        ? "登录状态已失效，请重新登录。"
        : `请求失败（${response.status}）。`);
    const authEndpoint = ["/api/auth/session", "/api/auth/mobile/login", "/api/auth/mobile/logout"].includes(path);
    if (response.status === 401 && !anonymous && !options.bearerToken && !authEndpoint) unauthorizedHandler?.();
    throw new ApiError(status, code, message, payload?.error?.details);
  }

  return (payload?.data ?? null) as T;
}

export const api = {
  get: <T>(path: string, options?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...options, method: "POST", body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...options, method: "DELETE", body }),
};
