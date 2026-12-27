import type { Metadata, Viewport } from "next";
import dynamic from "next/dynamic";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { PublicRuntimeProvider } from "@/components/public-runtime-provider";
import { PwaInstallProvider } from "@/components/pwa-install-provider";
import { ServiceWorkerRegistrar } from "@/components/service-worker-registrar";
import {
  getSiteOrigin,
  getProductionRuntimeConfigurationIssues,
  isRegistrationOpen,
  isPublicIndexingEnabled,
} from "@/lib/runtime-config";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { emailDeliveryAvailable } from "@/lib/server/email-delivery";
import {
  getPlatformRuntimeState,
  isMaintenancePageAllowed,
} from "@/lib/server/platform-runtime";
import { decodeEmergencyHeaderText } from "@/lib/emergency-header";
import { WeChatBrowserNotice } from "@/components/wechat-browser-notice";
import {
  affectedFeaturesForMode,
  platformRuntimeModeLabels,
  type PlatformRuntimeMode,
  type PlatformRuntimePublicState,
} from "@/lib/platform-runtime";
import { getSessionViewer } from "@/lib/server/auth/session";
import { buildSiteJsonLd } from "@/lib/structured-data";
import {
  isAdminPortalPath,
  isCommunityAuthEntry,
  isLocalQaPath,
  isPublicCommunityPath,
  safeCommunityReturnPath,
} from "@/lib/route-access";
import "./globals.css";

const CommunityRootShell = dynamic(() =>
  import("@/components/community-root-shell").then(
    (module) => module.CommunityRootShell,
  ),
);

export const metadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  title: "校园同学圈",
  description: "记录生活 · 认识同学 · 连接校园。面向广外同学的非官方校园社区。",
  applicationName: "校园同学圈",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "校园同学圈",
    statusBarStyle: "default",
  },
  robots: isPublicIndexingEnabled()
    ? { index: true, follow: true }
    : { index: false, follow: false, noarchive: true },
  openGraph: {
    type: "website",
    locale: "zh_CN",
    siteName: "校园同学圈",
    title: "校园同学圈",
    description: "记录生活 · 认识同学 · 连接校园。面向广外同学的非官方校园社区。",
    images: [
      {
        url: "/brand/gwtxq-og.png",
        width: 1200,
        height: 630,
        alt: "校园同学圈",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "校园同学圈",
    description: "记录生活 · 认识同学 · 连接校园。",
    images: ["/brand/gwtxq-og.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  // 移动浏览器键盘弹起时缩小布局视口，底部输入栏/发布栏被顶到键盘上方
  interactiveWidget: "resizes-content",
  // 与 v2 纸色顶栏一致；夜色主题由主题脚本改成墨绿黑
  themeColor: "#f3f4ef",
};

const themeInitScript = `
(() => {
  try {
    const storedTheme = localStorage.getItem("gdufs-theme");
    const validThemes = ["sunrise", "night", "ocean", "kapok", "library", "jade", "violet", "citrus", "aurora", "ink"];
    const theme = validThemes.includes(storedTheme || "") ? storedTheme : "sunrise";
    const darkThemes = ["night", "aurora", "ink"];
    const root = document.documentElement;

    root.dataset.theme = theme;
    root.classList.toggle("dark", darkThemes.includes(theme || ""));
    root.style.colorScheme = darkThemes.includes(theme || "") ? "dark" : "light";
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) themeColorMeta.setAttribute("content", darkThemes.includes(theme || "") ? "#121615" : "#f3f4ef");
  } catch {
    document.documentElement.dataset.theme = "sunrise";
  }
})();
`;

// crypto.randomUUID is a secure-context API: it exists on https and on
// localhost, but is undefined on a plain-http LAN origin (e.g. phone testing via
// http://192.168.x:3100). Provide an RFC4122 v4 fallback on top of getRandomValues
// (which IS available in insecure contexts). No-op whenever the native API exists,
// so production-over-https and localhost behaviour are unchanged.
const secureContextPolyfillScript = `
(() => {
  try {
    const c = globalThis.crypto;
    if (!c || typeof c.randomUUID === "function") return;
    c.randomUUID = function randomUUID() {
      const b = new Uint8Array(16);
      c.getRandomValues(b);
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = Array.from(b, (x) => x.toString(16).padStart(2, "0"));
      return h.slice(0, 4).join("") + "-" + h.slice(4, 6).join("") + "-" +
        h.slice(6, 8).join("") + "-" + h.slice(8, 10).join("") + "-" + h.slice(10, 16).join("");
    };
  } catch { /* no WebCrypto available */ }
})();
`;

export default async function RootLayout({
  children,
  postModal,
}: Readonly<{
  children: ReactNode;
  postModal?: ReactNode;
}>) {
  const requestHeaders = await headers();
  const pathname = requestHeaders.get("x-pathname") ?? "/";
  const search = requestHeaders.get("x-search") ?? "";
  const invalidProductionConfiguration =
    getProductionRuntimeConfigurationIssues().length > 0;
  if (invalidProductionConfiguration && pathname !== "/maintenance") {
    redirect("/maintenance");
  }
  const databaseEnabled =
    !invalidProductionConfiguration && isDatabaseConfigured();
  const communityProtected =
    databaseEnabled &&
    !isAdminPortalPath(pathname) &&
    !isPublicCommunityPath(pathname);
  const inspectCommunitySession =
    databaseEnabled &&
    (communityProtected || isCommunityAuthEntry(pathname));
  const [platformRuntime, sessionViewer] = await Promise.all([
    // A maintenance switch is a safety boundary. Always read it fresh here so
    // another request worker cannot serve one final ordinary page from its
    // short-lived in-memory cache immediately after the switch.
    databaseEnabled ? getPlatformRuntimeState() : null,
    inspectCommunitySession ? getSessionViewer() : null,
  ]);
  if (
    platformRuntime &&
    pathname &&
    !isMaintenancePageAllowed(pathname) &&
    platformRuntime.mode === "maintenance"
  ) {
    redirect("/maintenance");
  }
  if (communityProtected && !sessionViewer) {
    const from = safeCommunityReturnPath(`${pathname}${search}`);
    redirect(`/login?from=${encodeURIComponent(from)}`);
  }
  if (isCommunityAuthEntry(pathname) && sessionViewer) {
    const from = new URLSearchParams(search).get("from");
    redirect(safeCommunityReturnPath(from));
  }
  const authenticatedAppShell = communityProtected && Boolean(sessionViewer);
  const emergencyMode = requestHeaders.get("x-emergency-mode");
  const emergencyRuntimeMode: PlatformRuntimeMode | null =
    emergencyMode === "maintenance" || emergencyMode === "read_only"
      ? emergencyMode
      : null;
  const registrationOpen = !databaseEnabled || (
    emergencyMode !== "maintenance" &&
    emergencyMode !== "read_only" &&
    platformRuntime?.mode === "normal" &&
    isRegistrationOpen() &&
    emailDeliveryAvailable() &&
    !platformRuntime.affectedFeatures.includes("registration")
  );
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  const initialPlatformRuntime: PlatformRuntimePublicState | undefined =
    platformRuntime
      ? {
          mode: emergencyRuntimeMode ?? platformRuntime.mode,
          statusLabel: emergencyRuntimeMode
            ? platformRuntimeModeLabels[emergencyRuntimeMode]
            : platformRuntime.statusLabel,
          announcement: emergencyRuntimeMode
            ? decodeEmergencyHeaderText(
                requestHeaders.get("x-emergency-announcement-b64"),
              ) || platformRuntime.announcement
            : platformRuntime.announcement,
          expectedRecoveryAt: emergencyRuntimeMode
            ? requestHeaders.get("x-emergency-recovery-at") || null
            : platformRuntime.expectedRecoveryAt,
          updatedAt: emergencyRuntimeMode
            ? requestHeaders.get("x-emergency-updated-at") || platformRuntime.updatedAt
            : platformRuntime.updatedAt,
          affectedFeatures: emergencyRuntimeMode
            ? affectedFeaturesForMode(emergencyRuntimeMode)
            : platformRuntime.affectedFeatures,
        }
      : undefined;
  return (
    <html
      lang="zh-CN"
      suppressHydrationWarning
      data-e2e={process.env.E2E_TEST_MODE === "true" ? "true" : undefined}
    >
      <head>
        <script
          id="gdufs-theme-init"
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        <script
          id="gdufs-secure-context-polyfill"
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: secureContextPolyfillScript }}
        />
        <script
          id="gdufs-site-jsonld"
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(buildSiteJsonLd()) }}
        />
      </head>
      <body>
        <ServiceWorkerRegistrar />
        <WeChatBrowserNotice />
        <PwaInstallProvider>
          {isPublicCommunityPath(pathname) && !isLocalQaPath(pathname) ? (
            <PublicRuntimeProvider
              databaseEnabled={databaseEnabled}
              registrationOpen={registrationOpen}
            >
              {children}
            </PublicRuntimeProvider>
          ) : (
            <CommunityRootShell
              databaseEnabled={databaseEnabled}
              authenticated={authenticatedAppShell}
              initialPlatformRuntime={initialPlatformRuntime}
            >
              {children}{postModal}
            </CommunityRootShell>
          )}
        </PwaInstallProvider>
      </body>
    </html>
  );
}
