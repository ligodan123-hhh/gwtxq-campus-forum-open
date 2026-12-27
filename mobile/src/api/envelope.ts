/**
 * Shared API response envelope.
 *
 * Every route on the server is wrapped by `withApi`, which always answers with
 * `{ data, error, requestId }`. The client relies on that invariant: it unwraps
 * `data` on success and throws a typed ApiError otherwise.
 */

export type ApiEnvelope<T> = {
  data: T | null;
  error: { code: string; message: string; details?: Record<string, unknown> } | null;
  requestId: string;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** True when the failure is an auth problem the UI should route to login. */
  get isAuthError() {
    return this.status === 401 || this.code === "unauthorized";
  }

  /** True when the caller simply has no session yet, not a hard failure. */
  get isAnonymous() {
    return this.status === 401;
  }
}

/** Network-level failure (offline, DNS, timeout) as opposed to a server error. */
export class NetworkError extends Error {
  constructor(message = "网络连接失败，请检查网络后重试。") {
    super(message);
    this.name = "NetworkError";
  }
}
