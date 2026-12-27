import type { MetadataRoute } from "next";

import {
  getSiteOrigin,
  isPublicIndexingEnabled,
} from "@/lib/runtime-config";

export default function robots(): MetadataRoute.Robots {
  if (!isPublicIndexingEnabled()) {
    return {
      rules: { userAgent: "*", disallow: "/" },
    };
  }

  const origin = getSiteOrigin();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin/",
        "/creator-center/",
        "/forgot-password",
        "/login",
        "/maintenance",
        "/manage",
        "/me/",
        "/messages",
        "/network",
        "/organizations/",
        "/post/new",
        "/profile/local",
        "/qa",
        "/register",
        "/settings/",
        "/verify-email",
      ],
    },
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
