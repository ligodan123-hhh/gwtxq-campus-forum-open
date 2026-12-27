const mockClientBuild = process.env.APP_DATA_MODE !== "database";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep Next's generated types in the canonical directory so dev/test modes
  // cannot rewrite next-env.d.ts and tsconfig.json with historical cache paths.
  distDir: ".next",
  deploymentId: process.env.APP_RELEASE,
  images: {
    localPatterns: [
      { pathname: "**", search: "" },
      { pathname: "/api/media/public/**" },
    ],
  },

  devIndicators:
    process.env.E2E_TEST_MODE === "true" ? false : { position: "bottom-left" },
  // The 2C4G production host runs `pnpm typecheck` as a separate release gate.
  // Only that deployment job may skip Next's duplicate TypeScript pass so the
  // Linux-native build does not exhaust memory while the live service runs.
  typescript: {
    ignoreBuildErrors:
      process.env.NEXT_BUILD_SKIP_TYPECHECK_AFTER_GATE === "true",
  },
  experimental: {
    globalNotFound: true,
  },
  webpack(config, { dev, isServer }) {
    if (!dev && !isServer && config.optimization.splitChunks) {
      // Keep the production Webpack entry from fragmenting into many small
      // requests. The login resource/byte budgets cover the resulting payload.
      config.optimization.splitChunks.minSize = 60_000;
      config.optimization.splitChunks.maxInitialRequests = 17;
    }
    return config;
  },
  turbopack: mockClientBuild
    ? {
        resolveAlias: {
          "@/components/server-state-provider":
            "./components/server-state-provider-mock.tsx",
          "@/components/messages-route-client":
            "./components/messages-route-client-mock.tsx",
          "@/components/circles-route-client":
            "./components/circles-route-client-mock.tsx",
          "@/components/circle-detail-route-client":
            "./components/circle-detail-route-client-mock.tsx",
          "@/components/me-route-client":
            "./components/me-route-client-mock.tsx",
          "@/components/post-detail-route-client":
            "./components/post-detail-route-client-mock.tsx",
          "@/components/profile-avatar-link":
            "./components/profile-avatar-link-mock.tsx",
          "@/hooks/mock-bridge": "./hooks/mock-bridge-mock.ts",
        },
      }
    : {},
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          { key: "X-Accel-Buffering", value: "no" },
        ],
      },
    ];
  },
};

export default nextConfig;
