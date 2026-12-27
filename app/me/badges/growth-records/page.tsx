import { GrowthRecordsClient } from "@/components/growth-records-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default function GrowthRecordsPage() {
  return <GrowthRecordsClient databaseMode={isDatabaseConfigured()} />;
}
