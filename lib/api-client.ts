import { getClientInstanceId } from "@/lib/client-instance";

export class ApiClientError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

type ApiEnvelope<T> = { data: T | null; error: { code: string; message: string; details?: Record<string, unknown> } | null; requestId: string };

export async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const requestHeaders = new Headers(init?.headers);
  if (!requestHeaders.has("content-type")) {
    requestHeaders.set("content-type", "application/json");
  }
  const clientInstanceId = getClientInstanceId();
  if (clientInstanceId) requestHeaders.set("x-client-instance-id", clientInstanceId);
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: requestHeaders,
      credentials: "same-origin",
    });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiClientError(0, "network_error", "网络连接失败，请检查网络后重试。");
  }
  const invalidResponse = () => new ApiClientError(
    response.ok ? 502 : response.status,
    response.ok ? "invalid_response" : "service_unavailable",
    response.ok ? "服务器响应异常，请稍后重试。" : "服务暂时不可用，请稍后重试。",
  );
  const envelope = await response.json().catch((error: unknown) => {
    if (init?.signal?.aborted) throw error;
    throw invalidResponse();
  }) as ApiEnvelope<T>;
  if (!envelope || typeof envelope !== "object" || !("data" in envelope) || !("error" in envelope)) {
    throw invalidResponse();
  }
  if (!response.ok || envelope.error) {
    const details = { ...(envelope.error?.details ?? {}) };
    const retryAfter = Number(response.headers.get("retry-after") ?? 0);
    if (retryAfter > 0 && !details.retryAfterSeconds) {
      details.retryAfterSeconds = retryAfter;
    }
    throw new ApiClientError(
      response.status,
      envelope.error?.code ?? "request_failed",
      envelope.error?.message ?? "请求失败。",
      details,
    );
  }
  return envelope.data as T;
}
