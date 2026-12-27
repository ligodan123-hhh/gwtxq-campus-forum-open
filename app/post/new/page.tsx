import { Suspense } from "react";

import { PageSkeleton } from "@/components/page-skeleton";
import { PublishCenter } from "@/components/publish-center";
import { ServerPublishCenter } from "@/components/server-publish-center";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export default async function NewPostPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const routeKey = [params.type, params.draft, params.from, params.returnDraft]
    .map((value) => Array.isArray(value) ? value[0] : value ?? "")
    .join(":");
  return (
    <Suspense fallback={<PageSkeleton variant="form" label="发布器正在加载" />}>
      {isDatabaseConfigured()
        ? <ServerPublishCenter key={routeKey} />
        : <PublishCenter key={routeKey} />}
    </Suspense>
  );
}
