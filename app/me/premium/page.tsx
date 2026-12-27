import { CommercePreviewClient } from "@/components/commerce-preview-client";
import { notFound } from "next/navigation";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { isMockCommerceEnabled } from "@/lib/server/commerce";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import { isLocalQaModeEnabled } from "@/lib/server/local-qa";

export default async function PremiumPage({
  searchParams,
}: {
  searchParams: Promise<{ qa?: string }>;
}) {
  const query = await searchParams;
  const qaMode = isLocalQaModeEnabled(query.qa === "1");
  const databaseEnabled = isDatabaseConfigured();
  const featureEnabled = databaseEnabled
    ? await isPlatformFeatureEnabled("personalPremium")
    : false;
  if (!featureEnabled && !qaMode) notFound();
  return (
    <CommercePreviewClient
      kind="premium"
      availability={{
        featureEnabled,
        mockPaymentAvailable: databaseEnabled && isMockCommerceEnabled(),
        qaMode,
      }}
    />
  );
}
