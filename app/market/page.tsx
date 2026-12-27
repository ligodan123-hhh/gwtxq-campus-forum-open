import type { Metadata } from "next";

import { CanonicalCircleRedirect } from "@/components/canonical-circle-redirect";

export const metadata: Metadata = {
  title: "二手市场 - 校园同学圈",
};

export default function MarketPage() {
  return <CanonicalCircleRedirect slug="market" label="二手市场" />;
}
