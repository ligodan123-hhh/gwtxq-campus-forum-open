import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MobileShell } from "@/components/mobile-shell";
import { PostDetailRouteClient } from "@/components/post-detail-route-client";
import { Card, CardContent } from "@/components/ui/card";
import { getPostDetailById, getPostDetailStaticParams } from "@/lib/mock-data";
import { privatePageMetadata, publicPageMetadata } from "@/lib/public-metadata";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { getPublicPostPageMetadata } from "@/lib/server/public-page-metadata";
import { buildArticleJsonLd } from "@/lib/structured-data";
import { getSessionViewer } from "@/lib/server/auth/session";
import { findPost } from "@/lib/server/data/posts";
import type { ServerFeedItem } from "@/lib/community/types";

type PostPageProps = {
  params: Promise<{ id: string }>;
};

export function generateStaticParams() {
  return getPostDetailStaticParams();
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { id } = await params;
  const post = getPostDetailById(id);
  const path = `/posts/${encodeURIComponent(id)}`;
  if (post) {
    return publicPageMetadata({
      title: `${post.title} - 校园同学圈`,
      description: (post.excerpt || post.content || post.title).replace(/\s+/g, " ").slice(0, 150),
      path,
    });
  }
  if (isDatabaseConfigured() && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) {
    const record = await getPublicPostPageMetadata(id);
    if (record) {
      return publicPageMetadata({
        title: `${record.title} - 校园同学圈`,
        description: record.description,
        path,
        image: record.image,
      });
    }
  }
  return privatePageMetadata("内容暂不可公开访问 - 校园同学圈");
}

export default async function PostPage({ params }: PostPageProps) {
  const { id } = await params;
  const post = getPostDetailById(id);
  const databasePost = isDatabaseConfigured() && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id);

  if (!post && !id.startsWith("local-") && !databasePost) {
    notFound();
  }
  let initialPost: ServerFeedItem | null = null;
  if (databasePost) {
    const viewer = await getSessionViewer();
    if (!viewer) notFound();
    const serverPost = await findPost(id, viewer.user.id);
    if (!serverPost) notFound();
    initialPost = JSON.parse(JSON.stringify(serverPost)) as ServerFeedItem;
  }

  return (
    <MobileShell
      sidebar={
        <Card className="theme-card rounded-[22px]">
          <CardContent className="space-y-2 p-4 text-sm leading-6 text-muted-foreground">
            <h2 className="font-semibold text-foreground">友善交流</h2>
            <p>尊重不同观点，避免公开他人的敏感信息；如发现违规内容，可从右上角菜单举报。</p>
          </CardContent>
        </Card>
      }
    >
      {post ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(
              buildArticleJsonLd({
                title: post.title,
                description: (post.excerpt || post.content || post.title).replace(/\s+/g, " ").slice(0, 150),
                url: `/posts/${encodeURIComponent(id)}`,
                image: (post as { image?: string | null }).image,
                authorName: (post as { authorName?: string | null }).authorName ?? null,
              }),
            ),
          }}
        />
      ) : null}
      <PostDetailRouteClient
        postId={id}
        initialPost={initialPost}
      />
    </MobileShell>
  );
}
