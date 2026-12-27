import { redirect } from "next/navigation";

type FeaturePostPageProps = {
  params: Promise<{ featureType: string; postId: string }>;
};

/**
 * 结构化功能帖的原生深链形如 /feature/<type>/<postId>（App 冷启动会直接落到
 * 功能圈专用详情）。Web 端没有独立页面，统一回落到普通帖子详情，避免分享链接 404。
 */
export default async function FeaturePostRedirectPage({ params }: FeaturePostPageProps) {
  const { postId } = await params;
  redirect(`/posts/${encodeURIComponent(postId)}`);
}