import { randomUUID } from "node:crypto";
import * as Sentry from "@sentry/nextjs";

type SafeScalar = string | number | boolean | null;
type SafeMetadata = Record<string, SafeScalar>;

const SENSITIVE_KEY = /password|secret|token|cookie|authorization|captcha|totp|recovery|message|body|evidence|private|session|key/i;

function safeKey(value: string) {
  return value.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 80);
}

export function redactMetadata(value: Record<string, unknown> | undefined): SafeMetadata {
  if (!value) return {};
  const output: SafeMetadata = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = safeKey(rawKey);
    if (SENSITIVE_KEY.test(key)) {
      output[key] = "[REDACTED]";
      continue;
    }
    if (typeof rawValue === "string") output[key] = rawValue.slice(0, 200);
    else if (typeof rawValue === "number" && Number.isFinite(rawValue)) output[key] = rawValue;
    else if (typeof rawValue === "boolean" || rawValue === null) output[key] = rawValue;
    else output[key] = "[OMITTED]";
  }
  return output;
}

function errorCategory(error: unknown) {
  const names: string[] = [];
  const messages: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    if (current instanceof Error) {
      names.push(current.name || "Error");
      messages.push(current.message);
      current = current.cause;
      continue;
    }
    if (typeof current === "object" && "cause" in current) {
      current = current.cause;
      continue;
    }
    messages.push(String(current));
    break;
  }
  const signal = messages.join(" ");
  if (
    /fetch failed|error connecting|econnreset|etimedout|network|socket hang up/i.test(
      signal,
    )
  )
    return "transient_network_error";
  if (/destination stream closed|response body.*(?:locked|disturbed)/i.test(signal))
    return "response_stream_closed";
  return safeKey([...new Set(names)].join("_") || "unknown_error");
}

export type ProductionEvent = {
  category: "api" | "auth" | "staff_auth" | "privacy" | "upload" | "storage" | "email" | "cron" | "database" | "deploy" | "emergency";
  event: string;
  result: "success" | "failure" | "warning";
  actorId?: string | null;
  requestId?: string;
  route?: string;
  latencyMs?: number;
  error?: unknown;
  metadata?: Record<string, unknown>;
};

export async function captureProductionEvent(input: ProductionEvent) {
  const payload = {
    schemaVersion: 1,
    eventId: randomUUID(),
    occurredAt: new Date().toISOString(),
    category: input.category,
    event: safeKey(input.event),
    result: input.result,
    actorId: input.actorId?.slice(0, 80) ?? null,
    requestId: input.requestId?.slice(0, 80) ?? null,
    route: input.route?.slice(0, 160) ?? null,
    latencyMs: input.latencyMs && Number.isFinite(input.latencyMs) ? Math.round(input.latencyMs) : null,
    errorCategory: input.error ? errorCategory(input.error) : null,
    metadata: redactMetadata(input.metadata),
  };
  const line = JSON.stringify(payload);
  if (input.result === "failure") console.error(line);
  else if (process.env.STRUCTURED_LOG_LEVEL === "verbose") console.info(line);

  if (process.env.APP_ENV === "production" && process.env.SENTRY_DSN) {
    Sentry.withScope((scope) => {
      scope.setLevel(input.result === "failure" ? "error" : "warning");
      scope.setTags({
        category: payload.category,
        event: payload.event,
        result: payload.result,
      });
      scope.setContext("production_event", {
        eventId: payload.eventId,
        requestId: payload.requestId,
        route: payload.route,
        latencyMs: payload.latencyMs,
        metadata: payload.metadata,
      });
      if (input.error) Sentry.captureException(input.error);
      else Sentry.captureMessage(`${payload.category}.${payload.event}`);
    });
  }

  const url = process.env.ERROR_MONITORING_EVENT_URL?.trim();
  const token = process.env.ERROR_MONITORING_EVENT_TOKEN?.trim();
  if (!url || !token) return { delivered: false, reason: "NOT_CONFIGURED" as const };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: line,
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    return { delivered: response.ok, reason: response.ok ? null : `HTTP_${response.status}` };
  } catch {
    return { delivered: false, reason: "DELIVERY_FAILED" as const };
  }
}
