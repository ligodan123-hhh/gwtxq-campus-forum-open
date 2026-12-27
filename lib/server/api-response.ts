import { randomUUID } from "node:crypto";

import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { assertPlatformRuntimeAllowsApiRequest } from "@/lib/server/platform-runtime";
import { captureProductionEvent } from "@/lib/server/monitoring";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/**
 * 路径/查询参数里的 id 格式非法时，Postgres 会在类型转换阶段抛 SQLSTATE
 * 22P02（invalid_text_representation），当前会被当成未知错误返回 500，
 * 既让用户看到「服务暂时不可用」，也会污染 5xx 监控。这里统一按输入错误处理。
 */
const INVALID_INPUT_SQL_STATES = new Set(["22P02", "22007", "22003"]);

function invalidInputSqlState(error: unknown) {
  // drizzle 会把驱动错误包在 DrizzleQueryError 里，真正的 SQLSTATE 在 cause 链上。
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && INVALID_INPUT_SQL_STATES.has(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

export type ApiTiming = {
  measure<T>(name: string, operation: () => Promise<T>): Promise<T>;
};

const PUBLIC_SERVER_TIMING_SPANS = new Set([
  "auth",
  "db",
  "feed",
  "bootstrap",
  "campus-now",
  "contacts",
  "conversations",
  "profile",
  "unread",
  "rate_limit",
  "email",
]);

export function apiSuccess<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data, error: null, requestId: randomUUID() }, init);
}

export function apiFailure(
  status: number,
  code: string,
  message: string,
  requestId = randomUUID(),
  headers?: HeadersInit,
  details?: Record<string, unknown>,
) {
  return NextResponse.json(
    { data: null, error: { code, message, details }, requestId },
    { status, headers },
  );
}

export async function withApi<T>(handler: (timing: ApiTiming) => Promise<T>) {
  const requestId = randomUUID();
  const startedAt = performance.now();
  let requestPathname: string | undefined;
  const spans: Array<{ name: string; duration: number }> = [];
  const timing: ApiTiming = {
    async measure(name, operation) {
      const spanStartedAt = performance.now();
      try {
        return await operation();
      } finally {
        spans.push({
          name: name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32),
          duration: Math.max(0, performance.now() - spanStartedAt),
        });
      }
    },
  };
  const responseHeaders = () => {
    const headers = new Headers({ "x-request-id": requestId });
    const total = Math.max(0, performance.now() - startedAt).toFixed(1);
    headers.set(
      "Server-Timing",
      [
        `app;dur=${total}`,
        ...spans
          .filter(
            (span) =>
              process.env.NODE_ENV !== "production" ||
              PUBLIC_SERVER_TIMING_SPANS.has(span.name),
          )
          .map(
            (span) => `${span.name};dur=${span.duration.toFixed(1)}`,
          ),
      ].join(", "),
    );
    return headers;
  };
  try {
    const requestHeaders = await headers();
    requestPathname = requestHeaders.get("x-pathname") ?? undefined;
    await assertPlatformRuntimeAllowsApiRequest({
      pathname: requestPathname ?? "",
      method: requestHeaders.get("x-request-method") ?? "GET",
    });
    return apiSuccess(await handler(timing), { headers: responseHeaders() });
  } catch (error) {
    if (error instanceof ApiError) {
      const failureHeaders = responseHeaders();
      if (error.status === 429) {
        const retryAfterSeconds = Number(error.details?.retryAfterSeconds ?? 0);
        if (retryAfterSeconds > 0) {
          failureHeaders.set("Retry-After", String(Math.ceil(retryAfterSeconds)));
        }
      }
      return apiFailure(
        error.status,
        error.code,
        error.message,
        requestId,
        failureHeaders,
        error.details,
      );
    }
    if (error instanceof ZodError)
      return apiFailure(
        400,
        "invalid_input",
        error.issues[0]?.message ?? "请求参数不正确。",
        requestId,
        responseHeaders(),
      );
    if (invalidInputSqlState(error))
      return apiFailure(
        400,
        "invalid_input",
        "请求参数格式不正确。",
        requestId,
        responseHeaders(),
      );
    await captureProductionEvent({
      category: "api",
      event: "unhandled_route_error",
      result: "failure",
      requestId,
      route: requestPathname,
      latencyMs: performance.now() - startedAt,
      error,
    });
    return apiFailure(
      500,
      "internal_error",
      "服务暂时不可用，请稍后重试。",
      requestId,
      responseHeaders(),
    );
  }
}
