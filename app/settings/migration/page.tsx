import { notFound } from "next/navigation";

import { MigrationClient } from "@/components/migration-client";
import { isLocalQaModeEnabled } from "@/lib/server/local-qa";

export const dynamic = "force-dynamic";

export default function MigrationPage() {
  if (!isLocalQaModeEnabled()) notFound();
  return <MigrationClient />;
}
