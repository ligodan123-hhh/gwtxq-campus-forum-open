import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PromotionCenterClient } from "@/components/promotion-center-client";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { isPlatformFeatureEnabled } from "@/lib/server/feature-flags";

export const metadata: Metadata = { title: "帖子推广 - 校园同学圈" };
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function PromotionsPage() {
  const databaseEnabled = isDatabaseConfigured();
  const promotionEnabled = databaseEnabled
    ? await isPlatformFeatureEnabled("paidPromotion")
    : false;
  if (!promotionEnabled) notFound();
  return (
    <PromotionCenterClient
      databaseEnabled={databaseEnabled}
      promotionEnabled={promotionEnabled}
    />
  );
}
