import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentEditorClient } from "@/components/content-editor-client";
import { PageSkeleton } from "@/components/page-skeleton";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export const metadata: Metadata = {
  title: "编辑内容 - 校园同学圈",
};

export default async function ContentEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ContentEditorClient contentId={id} databaseMode={isDatabaseConfigured()} />
    </Suspense>
  );
}
