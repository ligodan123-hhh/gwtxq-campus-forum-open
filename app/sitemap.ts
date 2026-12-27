import type { MetadataRoute } from "next";

import {
  getSiteOrigin,
  isPublicIndexingEnabled,
} from "@/lib/runtime-config";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!isPublicIndexingEnabled()) return [];

  const origin = getSiteOrigin();
  return [
    { url: origin, changeFrequency: "daily", priority: 1 },
    {
      url: `${origin}/community-guidelines`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${origin}/privacy`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];
}
