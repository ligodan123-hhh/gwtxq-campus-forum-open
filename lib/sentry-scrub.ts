import type { ErrorEvent } from "@sentry/nextjs";

function withoutQuery(value: string | undefined) {
  if (!value) return value;
  try {
    const url = new URL(value);
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return value.split(/[?#]/, 1)[0];
  }
}

/** Keep production telemetry useful without forwarding user content or credentials. */
export function scrubSentryEvent(event: ErrorEvent) {
  if (event.request) {
    event.request.url = withoutQuery(event.request.url);
    event.request.cookies = undefined;
    event.request.data = undefined;
    event.request.headers = undefined;
    event.request.env = undefined;
  }
  event.user = event.user?.id
    ? { id: String(event.user.id).slice(0, 80) }
    : undefined;
  event.extra = undefined;
  event.contexts = event.contexts?.trace
    ? { trace: event.contexts.trace }
    : undefined;
  event.breadcrumbs = event.breadcrumbs?.map((breadcrumb) => ({
    category: breadcrumb.category,
    level: breadcrumb.level,
    message: breadcrumb.message?.slice(0, 160),
    timestamp: breadcrumb.timestamp,
    type: breadcrumb.type,
  }));
  return event;
}
