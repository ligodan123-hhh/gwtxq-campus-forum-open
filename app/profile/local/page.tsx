import { Suspense } from "react";

import { LocalPublicProfileRouteClient } from "@/components/local-public-profile-route-client";
import { ServerProfilePageClient } from "@/components/server-profile-page-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default function LocalPublicProfilePage() {
  return <Suspense fallback={<div className="min-h-dvh bg-background" />}>{isDatabaseConfigured() ? <ServerProfilePageClient owner={false} /> : <LocalPublicProfileRouteClient />}</Suspense>;
}
