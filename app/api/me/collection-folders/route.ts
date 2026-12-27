import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import { requireViewer } from "@/lib/server/auth/session";
import {
  createCollectionFolder,
  deleteCollectionFolder,
  listCollectionFolders,
  renameCollectionFolder,
  setCollectionFolderItem,
} from "@/lib/server/collections";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const mutationSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(1).max(30) }),
  z.object({ action: z.literal("rename"), folderId: z.string().uuid(), name: z.string().trim().min(1).max(30) }),
  z.object({ action: z.literal("delete"), folderId: z.string().uuid() }),
  z.object({ action: z.literal("assign"), folderId: z.string().uuid(), postId: z.string().uuid(), assigned: z.boolean() }),
]);

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return listCollectionFolders(viewer.user.id);
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const viewer = await requireViewer();
    const input = mutationSchema.parse(await request.json());
    if (input.action === "create") return createCollectionFolder({ userId: viewer.user.id, name: input.name });
    if (input.action === "rename") return renameCollectionFolder({ userId: viewer.user.id, folderId: input.folderId, name: input.name });
    if (input.action === "delete") return deleteCollectionFolder({ userId: viewer.user.id, folderId: input.folderId });
    return setCollectionFolderItem({ userId: viewer.user.id, folderId: input.folderId, postId: input.postId, assigned: input.assigned });
  });
}
