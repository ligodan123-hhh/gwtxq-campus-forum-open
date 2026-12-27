import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { getProductionRuntimeConfigurationIssues } from "@/lib/runtime-config";
import { encodeEmergencyHeaderText } from "@/lib/emergency-header";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const PRODUCTION_HIDDEN_PAGES = new Set(["/qa", "/settings/migration"]);
const PRIVATE_NO_INDEX_PREFIXES = [
  "/admin",
  "/creator-center",
  "/forgot-password",
  "/login",
  "/maintenance",
  "/manage",
  "/me",
  "/messages",
  "/network",
  "/organizations",
  "/post/new",
  "/profile/local",
  "/qa",
  "/register",
  "/settings",
  "/verify-email",
] as const;
const MAINTENANCE_PAGE_ALLOWLIST = new Set([
  "/maintenance",
  "/login",
  "/forgot-password",
  "/verify-email",
]);
const MAINTENANCE_AUTH_API_ALLOWLIST = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/session",
  "/api/auth/resend",
  "/api/auth/reset",
  "/api/auth/verify",
  "/api/auth/change-password",
  // Native client equivalents: during maintenance an App user must still be able
  // to sign in, probe the session and sign out, exactly like a browser user.
  "/api/auth/mobile/login",
  "/api/auth/mobile/logout",
  "/api/auth/mobile/session",
]);
const PLATFORM_WRITE_ALLOWLIST = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/resend",
  "/api/auth/reset",
  "/api/auth/verify",
  "/api/auth/change-password",
  "/api/auth/mobile/login",
  "/api/auth/mobile/logout",
  "/api/auth/mobile/session",
]);
// External providers do not send browser Origin/Sec-Fetch-Site headers. These
// exact routes must perform their own fail-closed signature verification.
const SIGNED_PROVIDER_API_ALLOWLIST = new Set(["/api/webhooks/email"]);
function isSignedProviderApi(pathname: string) {
  return (
    pathname === "/api/webhooks/email" ||
    pathname.startsWith("/api/webhooks/email/")
  );
}
// The React Native client is not a browser: it never sends an Origin or
// Sec-Fetch-Site header, so the browser same-origin CSRF gate would reject every
// mutating request. Those routes authenticate with an explicit bearer token
// instead of an ambient cookie, which is not CSRF-reachable — an attacker's page
// cannot read the token out of the device keychain. Only the /api/auth/mobile/*
// prefix (login / session / logout) may opt out of the origin gate; every other
// route keeps the strict browser rules and simply accepts bearer as an extra
// credential source on top of the cookie.
const NATIVE_CLIENT_API_PREFIX = "/api/auth/mobile/";
function isNativeClientApi(pathname: string) {
  return pathname.startsWith(NATIVE_CLIENT_API_PREFIX);
}

type EmergencyState = {
  mode: "normal" | "read_only" | "maintenance";
  announcement: string;
  reason: string;
  expectedRecoveryAt: string | null;
  updatedAt: string | null;
  source: "environment" | "remote";
};

let emergencyCache:
  | { value: EmergencyState; expiresAt: number }
  | undefined;

function emergencyMode(value: unknown): EmergencyState["mode"] {
  return value === "maintenance" || value === "read_only" ? value : "normal";
}

function environmentEmergencyState(): EmergencyState {
  return {
    mode: emergencyMode(process.env.PLATFORM_EMERGENCY_MODE),
    announcement: process.env.PLATFORM_EMERGENCY_ANNOUNCEMENT ?? "",
    reason: process.env.PLATFORM_EMERGENCY_REASON ?? "",
    expectedRecoveryAt: process.env.PLATFORM_EMERGENCY_RECOVERY_AT ?? null,
    updatedAt: process.env.PLATFORM_EMERGENCY_UPDATED_AT ?? null,
    source: "environment",
  };
}

async function getExternalEmergencyState(): Promise<EmergencyState> {
  const fallback = environmentEmergencyState();
  const url = process.env.EMERGENCY_CONTROL_URL;
  if (!url) return fallback;
  if (process.env.NODE_ENV === "production" && !url.startsWith("https://")) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
        return emergencyCache?.value ?? fallback;
      }
    } catch {
      return emergencyCache?.value ?? fallback;
    }
  }
  if (emergencyCache && emergencyCache.expiresAt > Date.now()) {
    return emergencyCache.value;
  }
  try {
    const response = await fetch(url, {
      headers: process.env.EMERGENCY_CONTROL_TOKEN
        ? { authorization: `Bearer ${process.env.EMERGENCY_CONTROL_TOKEN}` }
        : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(1_200),
    });
    if (!response.ok) return emergencyCache?.value ?? fallback;
    const input = (await response.json()) as Record<string, unknown>;
    const value: EmergencyState = {
      mode: emergencyMode(input.mode),
      announcement: typeof input.announcement === "string" ? input.announcement.slice(0, 500) : "",
      reason: typeof input.reason === "string" ? input.reason.slice(0, 300) : "",
      expectedRecoveryAt:
        typeof input.expectedRecoveryAt === "string"
          ? input.expectedRecoveryAt
          : null,
      updatedAt: typeof input.updatedAt === "string" ? input.updatedAt : null,
      source: "remote",
    };
    emergencyCache = { value, expiresAt: Date.now() + 2_000 };
    return value;
  } catch {
    return emergencyCache?.value ?? fallback;
  }
}

function requestIsSecure(request: NextRequest) {
  if (request.nextUrl.protocol === "https:") return true;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto && forwardedProto.split(",")[0].trim() === "https") {
    return true;
  }
  const firstOrigin = process.env.APP_ORIGIN?.split(",")[0]?.trim();
  if (firstOrigin) {
    try {
      return new URL(firstOrigin).protocol === "https:";
    } catch {
      // malformed APP_ORIGIN must not change the security decision
    }
  }
  return false;
}

function contentSecurityPolicy(nonce: string, enforceHttps: boolean) {
  const development = process.env.NODE_ENV !== "production";
  // The isolated HTTP preview has an exact loopback storage endpoint. Keep the
  // normal nonce/origin policy, rather than asking its browser to trust a CA.
  const localStorageSource = !enforceHttps &&
    process.env.APP_ENV === "local-test" &&
    process.env.NEXT_PUBLIC_APP_URL === "http://127.0.0.1:3240" &&
    process.env.R2_ENDPOINT === "http://127.0.0.1:13900"
    ? " http://127.0.0.1:13900" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: https:${localStorageSource}`,
    "font-src 'self' data:",
    `connect-src 'self' https: wss:${development ? " ws:" : ""}${localStorageSource}`,
    `media-src 'self' blob: https:${localStorageSource}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "worker-src 'self' blob:",
    // Only force https upgrades on a genuinely secure deployment; plain-http LAN
    // staging has no TLS endpoint and the directive would break same-origin assets.
    ...(development || !enforceHttps ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

function originAllowed(request: NextRequest) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  const configured = (process.env.APP_ORIGIN ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const allowed = new Set([request.nextUrl.origin, ...configured]);
  if (origin && !allowed.has(origin)) {
    const appEnv = process.env.APP_ENV;
    if (!["local", "local-test"].includes(appEnv || "")) return false;
    try {
      const source = new URL(origin);
      const target = new URL(request.nextUrl.origin);
      const loopback = new Set(["localhost", "127.0.0.1"]);
      const sourcePort =
        source.port || (source.protocol === "https:" ? "443" : "80");
      const targetPort =
        target.port || (target.protocol === "https:" ? "443" : "80");
      if (
        source.protocol !== target.protocol ||
        sourcePort !== targetPort ||
        !loopback.has(source.hostname) ||
        !loopback.has(target.hostname)
      ) {
        return false;
      }
    } catch {
      return false;
    }
  }
  if (fetchSite === "cross-site") return false;
  if (process.env.NODE_ENV === "production" && !origin && !fetchSite) {
    return false;
  }
  return true;
}

function maintenanceApiAllowed(pathname: string) {
  return (
    pathname === "/api/health" ||
    pathname === "/api/health/ready" ||
    pathname === "/api/app/runtime" ||
    pathname === "/api/app/bootstrap" ||
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/api/internal/") ||
    isSignedProviderApi(pathname) ||
    MAINTENANCE_AUTH_API_ALLOWLIST.has(pathname)
  );
}

function maintenancePageAllowed(pathname: string) {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    MAINTENANCE_PAGE_ALLOWLIST.has(pathname)
  );
}

function platformUnavailableResponse(state: {
  announcement: string;
  expectedRecoveryAt: string | null;
}) {
  return NextResponse.json(
    {
      data: null,
      error: {
        code: "platform_maintenance",
        message: state.announcement || "平台正在维护，请稍后再试。",
        details: {
          expectedRecoveryAt: state.expectedRecoveryAt,
          recoveryPath: "/admin?section=flags",
        },
      },
      requestId: crypto.randomUUID(),
    },
    {
      status: 503,
      headers: {
        "cache-control": "no-store",
        "retry-after": "60",
      },
    },
  );
}

function configurationUnavailableResponse() {
  return NextResponse.json(
    {
      data: null,
      error: {
        code: "runtime_configuration_unavailable",
        message: "平台正在完成上线前配置，请稍后再试。",
      },
      requestId: crypto.randomUUID(),
    },
    {
      status: 503,
      headers: {
        "cache-control": "no-store",
        "retry-after": "30",
      },
    },
  );
}

function platformReadOnlyResponse(state: {
  announcement: string;
  reason: string;
}) {
  return NextResponse.json(
    {
      data: null,
      error: {
        code: "platform_read_only",
        message:
          state.announcement ||
          state.reason ||
          "平台当前为只读模式，你仍可浏览，暂时不能提交修改。",
        details: {
          recoveryPath: "/admin?section=flags",
        },
      },
      requestId: crypto.randomUUID(),
    },
    {
      status: 423,
      headers: {
        "cache-control": "no-store",
      },
    },
  );
}

function platformWriteAllowed(pathname: string) {
  return (
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/api/internal/") ||
    isSignedProviderApi(pathname) ||
    PLATFORM_WRITE_ALLOWLIST.has(pathname)
  );
}

function maintenancePageResponse(input: {
  announcement: string;
  retryAfter: string;
}) {
  const heading = "校园同学圈正在维护";
  const message = input.announcement || "服务暂时不可用，我们正在处理。请稍后重新打开。";
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${heading}</title><style>body{margin:0;background:#f5f7f8;color:#172033;font-family:system-ui,-apple-system,sans-serif}main{min-height:100vh;display:grid;place-items:center;padding:24px}.card{max-width:380px;border:1px solid #dce3e8;border-radius:24px;background:#fff;padding:28px;text-align:center;box-shadow:0 16px 45px #0f172a14}h1{font-size:21px;margin:0 0 12px}p{color:#64748b;line-height:1.75;margin:0}</style></head><body><main><section class="card"><h1>${heading}</h1><p>${message.replace(/[<>&"']/g, "")}</p></section></main></body></html>`;
  return new NextResponse(html, {
    status: 503,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/html; charset=utf-8",
      "retry-after": input.retryAfter,
      "x-robots-tag": "noindex, nofollow, noarchive",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

function isPrivateIndexPath(pathname: string) {
  return PRIVATE_NO_INDEX_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function hstsValue() {
  const raw = process.env.HSTS_MAX_AGE_SECONDS?.trim();
  if (!raw) return null;
  const seconds = Number(raw);
  if (!Number.isInteger(seconds) || seconds <= 0 || seconds > 31_536_000) {
    return null;
  }
  return `max-age=${seconds}`;
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const invalidProductionConfiguration =
    getProductionRuntimeConfigurationIssues().length > 0;
  const configurationHealthPath =
    pathname === "/api/health" || pathname === "/api/health/ready";
  if (
    invalidProductionConfiguration &&
    pathname.startsWith("/api/") &&
    !configurationHealthPath
  ) {
    return configurationUnavailableResponse();
  }
  if (
    invalidProductionConfiguration &&
    !pathname.startsWith("/api/") &&
    pathname !== "/maintenance"
  ) {
    return maintenancePageResponse({
      announcement: "平台正在完成上线前安全配置，请稍后再试。",
      retryAfter: "30",
    });
  }
  if (
    process.env.NODE_ENV === "production" &&
    PRODUCTION_HIDDEN_PAGES.has(pathname)
  ) {
    return new NextResponse(null, { status: 404 });
  }
  const emergency = await getExternalEmergencyState();
  if (emergency.mode === "maintenance") {
    if (pathname.startsWith("/api/") && !maintenanceApiAllowed(pathname)) {
      return platformUnavailableResponse(emergency);
    }
    if (!pathname.startsWith("/api/") && !maintenancePageAllowed(pathname)) {
      return maintenancePageResponse({
        announcement: emergency.announcement,
        retryAfter: "60",
      });
    }
  }
  if (
    emergency.mode === "read_only" &&
    pathname.startsWith("/api/") &&
    !SAFE_METHODS.has(request.method) &&
    !platformWriteAllowed(pathname)
  ) {
    return platformReadOnlyResponse(emergency);
  }
  if (
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/internal/") &&
    !isSignedProviderApi(pathname) &&
    !isNativeClientApi(pathname) &&
    !SAFE_METHODS.has(request.method) &&
    !originAllowed(request)
  ) {
    return NextResponse.json(
      {
        data: null,
        error: { code: "invalid_origin", message: "请求来源无效。" },
        requestId: crypto.randomUUID(),
      },
      { status: 403 },
    );
  }

  const nonce = btoa(crypto.randomUUID());
  // Real production keeps the directive regardless of edge headers; non-production
  // (staging/test) only emits it when the request is actually over https.
  const enforceHttps = requestIsSecure(request) || process.env.APP_ENV === "production";
  const policy = contentSecurityPolicy(nonce, enforceHttps);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);
  requestHeaders.set("x-search", request.nextUrl.search);
  requestHeaders.set("x-request-method", request.method);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("x-emergency-mode", emergency.mode);
  requestHeaders.set(
    "x-emergency-announcement-b64",
    encodeEmergencyHeaderText(emergency.announcement),
  );
  requestHeaders.set(
    "x-emergency-recovery-at",
    emergency.expectedRecoveryAt ?? "",
  );
  requestHeaders.set("x-emergency-updated-at", emergency.updatedAt ?? "");
  requestHeaders.set("x-emergency-source", emergency.source);
  if (invalidProductionConfiguration) {
    requestHeaders.set("x-runtime-config-status", "invalid");
  }
  requestHeaders.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  if (isPrivateIndexPath(pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  const hsts = process.env.NODE_ENV === "production" ? hstsValue() : null;
  if (hsts) {
    response.headers.set("Strict-Transport-Security", hsts);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
