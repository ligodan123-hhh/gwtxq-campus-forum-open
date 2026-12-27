import { createHash } from "node:crypto";

import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { z } from "zod";

const metricSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.enum([
    "TTFB",
    "FCP",
    "LCP",
    "INP",
    "CLS",
    "FID",
    "ROUTE",
    "API",
    "RSC_TTFB",
    "RSC_DOWNLOAD",
    "CLIENT_RENDER",
    "MEANINGFUL_UI",
    "LONG_TASK",
  ]),
  value: z.number().finite().min(0).max(180_000),
  rating: z.enum(["good", "needs-improvement", "poor", "unknown"]),
  navigationType: z.string().trim().max(40),
  route: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^\/[A-Za-z0-9_:/.-]*$/),
  fromRoute: z.string().trim().max(120).regex(/^\/[A-Za-z0-9_:/.-]*$/).optional(),
  toRoute: z.string().trim().max(120).regex(/^\/[A-Za-z0-9_:/.-]*$/).optional(),
  resource: z.string().trim().max(160).regex(/^\/[A-Za-z0-9_:/.-]*$/).optional(),
});

const schema = z.object({
  device: z.enum(["mobile", "tablet", "desktop"]),
  network: z.enum(["slow-2g", "2g", "3g", "4g", "unknown"]),
  saveData: z.boolean(),
  metrics: z.array(metricSchema).min(1).max(20),
});

const buckets = new Map<string, { count: number; resetAt: number }>();

function allowed(request: Request) {
  const address =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  const key = createHash("sha256").update(address).digest("hex");
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  current.count += 1;
  return current.count <= 30;
}

function cloudflarePop(request: Request) {
  const ray = request.headers.get("cf-ray") ?? "";
  const pop = ray.split("-").at(-1)?.toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(pop) ? pop : "unknown";
}

export async function POST(request: Request) {
  if (!allowed(request)) return new NextResponse(null, { status: 204 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  const pop = cloudflarePop(request);
  const activeSpan = Sentry.getActiveSpan();
  const metricMaximums = new Map<string, number>();
  for (const metric of parsed.data.metrics) {
    metricMaximums.set(
      metric.name,
      Math.max(metricMaximums.get(metric.name) ?? 0, metric.value),
    );
  }
  activeSpan?.setAttributes({
    "rum.device": parsed.data.device,
    "rum.network": parsed.data.network,
    "rum.save_data": parsed.data.saveData,
    "rum.cloudflare_pop": pop,
    "rum.route": parsed.data.metrics[0]?.route ?? "/",
    ...Object.fromEntries(
      [...metricMaximums].map(([name, value]) => [
        `rum.${name.toLowerCase()}`,
        Math.round(value * 1000) / 1000,
      ]),
    ),
  });
  console.info(
    JSON.stringify({
      schemaVersion: 1,
      category: "performance",
      event: "web_vitals",
      occurredAt: new Date().toISOString(),
      release: process.env.APP_RELEASE ?? "unknown",
      pop,
      device: parsed.data.device,
      network: parsed.data.network,
      saveData: parsed.data.saveData,
      metrics: parsed.data.metrics,
    }),
  );
  return new NextResponse(null, { status: 204 });
}
