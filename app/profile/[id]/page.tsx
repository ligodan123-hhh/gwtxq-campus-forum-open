import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MobileShell } from "@/components/mobile-shell";
import { DeletedProfileNotice } from "@/components/deleted-profile-notice";
import { PublicProfileClient } from "@/components/public-profile-client";
import { ServerProfilePageClient } from "@/components/server-profile-page-client";
import type { ServerFeedItem } from "@/lib/community/types";
import { circles, getPostsByAuthor, getProfileById, profiles } from "@/lib/mock-data";
import { isOfficialCircle } from "@/lib/mock-store";
import { privatePageMetadata, publicPageMetadata } from "@/lib/public-metadata";
import { getSessionViewer } from "@/lib/server/auth/session";
import { listAuthorPosts } from "@/lib/server/data/posts";
import { isDatabaseConfigured } from "@/lib/server/db/client";
import { getPublicProfilePageMetadata } from "@/lib/server/public-page-metadata";
import { getPublicProfileForViewer } from "@/lib/server/public-profile";
import { requireProfileAccess } from "@/lib/server/profile-visibility";

type ProfilePageProps = {
  params: Promise<{ id: string }>;
};

function resolveProfileId(id: string) {
  return id === "1" ? "u-lin" : id;
}

export function generateStaticParams() {
  return [...profiles.map((profile) => ({ id: profile.id })), { id: "1" }];
}

export async function generateMetadata({ params }: ProfilePageProps): Promise<Metadata> {
  const { id } = await params;
  const profile = getProfileById(resolveProfileId(id));
  const path = `/profile/${encodeURIComponent(id)}`;
  if (profile) {
    return publicPageMetadata({
      title: `${profile.nickname} - 校园同学圈`,
      description: `${profile.nickname} 在校园同学圈的个人主页。`,
      path,
    });
  }
  if (isDatabaseConfigured()) {
    const record = await getPublicProfilePageMetadata(id);
    if (record) {
      return publicPageMetadata({
        title: `${record.title} - 校园同学圈`,
        description: record.description,
        path,
        image: record.image,
      });
    }
  }
  return privatePageMetadata("个人主页暂不可公开访问 - 校园同学圈");
}

export default async function ProfilePage({ params }: ProfilePageProps) {
  const { id } = await params;
  if (isDatabaseConfigured()) {
    const viewer = await getSessionViewer();
    if (!viewer)
      return (
        <MobileShell>
          <ServerProfilePageClient owner={false} profileUserId={id} />
        </MobileShell>
      );
    const access = await requireProfileAccess(id, viewer.user.id);
    const [initialProfile, initialPosts] = await Promise.all([
      getPublicProfileForViewer(id, viewer.user.id),
      access.privacy.showPosts === false && !access.owner
        ? Promise.resolve([])
        : listAuthorPosts(id, viewer.user.id),
    ]);
    if (initialProfile.accountDeleted) return <DeletedProfileNotice />;
    return (
      <MobileShell>
        <ServerProfilePageClient
          owner={false}
          profileUserId={id}
          initialProfile={initialProfile}
          initialPosts={JSON.parse(JSON.stringify(initialPosts)) as ServerFeedItem[]}
        />
      </MobileShell>
    );
  }
  const profile = getProfileById(resolveProfileId(id));

  if (!profile) {
    notFound();
  }

  const authorPosts = getPostsByAuthor(profile.id);
  const joinedCircles = circles.filter(
    (circle) => profile.joinedCircleSlugs.includes(circle.slug) && !isOfficialCircle(circle),
  );

  return (
    <MobileShell>
      <PublicProfileClient
        initialProfile={profile}
        joinedCircles={joinedCircles}
        authorPosts={authorPosts}
      />
    </MobileShell>
  );
}
