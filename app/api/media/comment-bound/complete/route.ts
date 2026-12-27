import { POST as completeUpload } from "@/app/api/media/complete/route";
import { withCommentBoundAccount } from "@/lib/server/comment-bound-media";

export async function POST(request: Request) {
  return withCommentBoundAccount(request, completeUpload);
}
