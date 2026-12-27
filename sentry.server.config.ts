import * as Sentry from "@sentry/nextjs";

import { scrubSentryEvent } from "@/lib/sentry-scrub";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled:
    ["production", "staging"].includes(process.env.APP_ENV ?? "") &&
    Boolean(process.env.SENTRY_DSN),
  environment: process.env.APP_ENV ?? process.env.NODE_ENV,
  release: process.env.APP_RELEASE,
  sendDefaultPii: false,
  tracesSampleRate: 0.05,
  beforeSend: scrubSentryEvent,
});
