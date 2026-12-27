import { withApi } from "@/lib/server/api-response";
import { requireCampusMember } from "@/lib/server/auth/session";
import { requireConversationMember } from "@/lib/server/data/conversations";
import { clearTyping, markTyping } from "@/lib/server/typing-presence";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApi(async () => {
    const viewer = await requireCampusMember();
    const { id } = await params;
    await requireConversationMember(id, viewer.user.id);
    const raw = await request.text();
    let active = true;
    if (raw.trim()) {
      try {
        active = (JSON.parse(raw) as { active?: unknown }).active !== false;
      } catch {
        active = true;
      }
    }
    if (active) markTyping(id, viewer.user.id);
    else clearTyping(id, viewer.user.id);
    return { typing: active };
  });
}
