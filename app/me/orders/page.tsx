import { CommercePreviewClient } from "@/components/commerce-preview-client";
import { notFound } from "next/navigation";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";
import { isLocalQaModeEnabled } from "@/lib/server/local-qa";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ qa?: string }>;
}) {
  const query = await searchParams;
  const qaMode = isLocalQaModeEnabled(query.qa === "1");
  const featureEnabled = isDatabaseConfigured()
    ? await isPlatformFeatureEnabled("personalPremium")
    : false;
  if (!featureEnabled && !qaMode) notFound();
  return (
    <CommercePreviewClient
      kind="orders"
      availability={{
        featureEnabled: false,
        mockPaymentAvailable: false,
        qaMode,
      }}
    />
  );
}
