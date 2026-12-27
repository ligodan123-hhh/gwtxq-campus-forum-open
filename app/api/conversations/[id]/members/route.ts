import { eq } from "drizzle-orm";

import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { requireConversationMember } from "@/lib/server/data/conversations";
import { getDatabase } from "@/lib/server/db/client";
import { conversationMembers, mediaAssets, profiles } from "@/lib/server/db/schema";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id } = await params;
    await requireConversationMember(id, viewer.user.id);
    const rows = await getDatabase().select({ member: conversationMembers, profile: profiles, avatarUrl: mediaAssets.publicUrl }).from(conversationMembers)
      .innerJoin(profiles, eq(profiles.userId, conversationMembers.userId))
      .leftJoin(mediaAssets, eq(mediaAssets.id, profiles.avatarMediaId))
      .where(eq(conversationMembers.conversationId, id));
    return rows.map(({ member, profile, avatarUrl }) => ({ id: profile.userId, nickname: profile.nickname, initials: profile.initials, avatarMediaId: profile.avatarMediaId, avatarUrl, joinedAt: member.joinedAt }));
  });
}
