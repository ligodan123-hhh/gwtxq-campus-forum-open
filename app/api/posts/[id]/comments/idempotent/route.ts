import { createComment } from "@/lib/server/comment-create";

// Older releases have no POST handler at this path, so a rollback cannot
// silently turn a protected retry into an unprotected legacy submission.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return createComment(request, context, "idempotent");
}
