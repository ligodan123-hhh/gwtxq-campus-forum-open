import PostPage from "@/app/posts/[id]/page";
import { FeaturePostRouteClient } from "@/components/feature-post-route-client";
import { LocalPostRouteClient } from "@/components/local-post-route-client";
import { PostOverlayShell } from "@/components/post-overlay-shell";

export default async function InterceptedPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <PostOverlayShell>
      {id === "local" ? (
        <LocalPostRouteClient />
      ) : id === "feature" ? (
        <FeaturePostRouteClient />
      ) : (
        <PostPage params={Promise.resolve({ id })} />
      )}
    </PostOverlayShell>
  );
}
