import type { Metadata } from "next";

import { CanonicalCircleRedirect } from "@/components/canonical-circle-redirect";

export const metadata: Metadata = {
  title: "寻找搭子 - 校园同学圈",
};

export default function BuddyPage() {
  return <CanonicalCircleRedirect slug="buddy" label="寻找搭子" />;
}
