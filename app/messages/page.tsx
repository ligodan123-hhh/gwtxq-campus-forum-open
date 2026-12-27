import { Suspense } from "react";

import { MessagesRouteClient } from "@/components/messages-route-client";
import { PageSkeleton } from "@/components/page-skeleton";

export default function MessagesPage() {
  return (
    <Suspense fallback={<PageSkeleton variant="messages" label="消息正在加载" />}>
      <MessagesRouteClient />
    </Suspense>
  );
}
