import { and, eq, isNull } from "drizzle-orm";

import { normalizeProfileFieldVisibility } from "@/lib/profile";
import { getDatabase } from "@/lib/server/db/client";
import {
  circles,
  mediaAssets,
  posts,
  profiles,
  userPreferences,
  users,
} from "@/lib/server/db/schema";

export type PublicPageMetadataRecord = {
  title: string;
  description: string;
  image: string | null;
};

function summary(value: string, fallback: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return (normalized || fallback).slice(0, 150);
}

export async function getPublicPostPageMetadata(
  postId: string,
): Promise<PublicPageMetadataRecord | null> {
  try {
    const [row] = await getDatabase()
      .select({
        title: posts.title,
        summary: posts.summary,
        body: posts.body,
        anonymous: posts.anonymous,
        mediaId: mediaAssets.id,
        image: mediaAssets.publicUrl,
      })
      .from(posts)
      .leftJoin(mediaAssets, eq(mediaAssets.id, posts.coverMediaId))
      .where(
        and(
          eq(posts.id, postId),
          eq(posts.visibility, "public"),
          eq(posts.auditStatus, "approved"),
          eq(posts.moderationVisibility, "public"),
          eq(posts.publicationState, "published"),
          isNull(posts.deletedAt),
        ),
      )
      .limit(1);
    if (!row) return null;
    const title = summary(row.title || row.body, "校园内容").slice(0, 60);
    return {
      title,
      description: summary(row.summary || row.body, "来自校园同学圈的校园内容。"),
      image: row.anonymous && row.image && row.mediaId
        ? `/api/media/public/asset/${row.mediaId}`
        : row.image,
    };
  } catch {
    return null;
  }
}

export async function getPublicProfilePageMetadata(
  userId: string,
): Promise<PublicPageMetadataRecord | null> {
  try {
    const [row] = await getDatabase()
      .select({
        nickname: profiles.nickname,
        bio: profiles.bio,
        auditStatus: profiles.auditStatus,
        lifecycleStatus: users.lifecycleStatus,
        privacy: userPreferences.privacy,
        image: mediaAssets.publicUrl,
      })
      .from(profiles)
      .innerJoin(users, eq(users.id, profiles.userId))
      .leftJoin(userPreferences, eq(userPreferences.userId, profiles.userId))
      .leftJoin(mediaAssets, eq(mediaAssets.id, profiles.avatarMediaId))
      .where(eq(profiles.userId, userId))
      .limit(1);
    if (
      !row ||
      row.auditStatus !== "approved" ||
      row.lifecycleStatus !== "active" ||
      String(row.privacy?.profileVisibility ?? "public") !== "public"
    ) {
      return null;
    }
    const visibility = normalizeProfileFieldVisibility(
      row.privacy as Record<string, unknown> | undefined,
    );
    return {
      title: row.nickname,
      description:
        visibility.bio === "public"
          ? summary(row.bio, `${row.nickname} 在校园同学圈的个人主页。`)
          : `${row.nickname} 在校园同学圈的个人主页。`,
      image: row.image,
    };
  } catch {
    return null;
  }
}

export async function getPublicCirclePageMetadata(
  slug: string,
): Promise<PublicPageMetadataRecord | null> {
  try {
    const [row] = await getDatabase()
      .select({
        name: circles.name,
        description: circles.description,
        lifecycleStatus: circles.lifecycleStatus,
        image: mediaAssets.publicUrl,
      })
      .from(circles)
      .leftJoin(mediaAssets, eq(mediaAssets.id, circles.avatarMediaId))
      .where(
        and(
          eq(circles.slug, slug),
          eq(circles.visibility, "public"),
          eq(circles.auditStatus, "approved"),
        ),
      )
      .limit(1);
    if (!row) return null;
    return {
      title: row.name,
      description:
        row.lifecycleStatus === "archived"
          ? `${row.name}已关闭，历史内容仍保留。`
          : summary(row.description, `${row.name}是校园同学圈中的校园圈子。`),
      image: row.image,
    };
  } catch {
    return null;
  }
}
