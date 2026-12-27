import { CreatorAnalyticsClient } from "@/components/creator-analytics-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default function CreatorAnalyticsPage() {
  return <CreatorAnalyticsClient databaseEnabled={isDatabaseConfigured()} />;
}
